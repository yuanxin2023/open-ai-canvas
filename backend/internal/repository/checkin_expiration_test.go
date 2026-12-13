package repository

import (
	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
	"testing"
	"time"
)

func seedExpiringCheckin(t *testing.T, r *Repository, amount int64, expiry time.Time) {
	t.Helper()
	if _, _, err := r.GrantCreditsOnce("buyer", model.CreditLedgerCheckinBonus, amount, "checkin:"+newRepositoryID(), "签到", &expiry); err != nil {
		t.Fatal(err)
	}
}

func TestCheckinExpiryPreservesPermanentAndConsumedCredits(t *testing.T) {
	r := setupBillingPoolTestRepo(t)
	if _, _, err := r.GrantCreditsOnce("buyer", model.CreditLedgerPaymentTopup, 100, "topup", "充值"); err != nil {
		t.Fatal(err)
	}
	expiry := time.Now().Add(time.Hour)
	seedExpiringCheckin(t, r, 20, expiry)
	if _, granted, err := r.GrantCreditsOnce("buyer", model.CreditLedgerCheckinBonus, 20, "duplicate", "签到", &expiry); err != nil || !granted {
		t.Fatal(err)
	}
	if _, granted, err := r.GrantCreditsOnce("buyer", model.CreditLedgerCheckinBonus, 20, "duplicate", "签到", &expiry); err != nil || granted {
		t.Fatalf("duplicate=%v err=%v", granted, err)
	}
	if _, err := r.AdjustCredits("buyer", "admin", -15, "扣减"); err != nil {
		t.Fatal(err)
	}
	if err := r.ExpireCheckinCredits("buyer", expiry); err != nil {
		t.Fatal(err)
	}
	if err := r.ExpireCheckinCredits("buyer", expiry.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	a, err := r.CreditAccount("buyer")
	if err != nil || a.AvailableMicrocredits != 100 {
		t.Fatalf("balance=%+v err=%v", a, err)
	}
	var sum int64
	r.db.Model(&model.CreditLedgerEntry{}).Select("COALESCE(SUM(amount_microcredits), 0)").Where("type = ?", checkinExpirationType).Scan(&sum)
	if sum != -25 {
		t.Fatalf("expired=%d", sum)
	}
}

func TestCheckinReservationRefundKeepsOriginalDeadline(t *testing.T) {
	for _, expired := range []bool{false, true} {
		t.Run(map[bool]string{true: "expired", false: "active"}[expired], func(t *testing.T) {
			r := setupBillingPoolTestRepo(t)
			expiry := time.Now().Add(time.Hour)
			seedExpiringCheckin(t, r, 20, expiry)
			order := model.BillingOrder{ID: "order", UserID: "buyer", BillingAccountID: model.PersonalCreditAccountID("buyer")}
			change := func(a, held int64) {
				t.Helper()
				if err := r.db.Transaction(func(tx *gorm.DB) error {
					_, err := applyAccountPoolDeltas(tx, order, poolAllocation{General: a}, poolAllocation{General: held}, true, true)
					return err
				}); err != nil {
					t.Fatal(err)
				}
			}
			change(-15, 15)
			if expired {
				if err := r.db.Model(&model.CreditLedgerEntry{}).Where("type = ?", model.CreditLedgerCheckinBonus).Update("checkin_expires_at", time.Now().Add(-time.Hour)).Error; err != nil {
					t.Fatal(err)
				}
				if err := r.ExpireCheckinCredits("buyer", time.Now()); err != nil {
					t.Fatal(err)
				}
			}
			// Settle 10 of the 15 reserved credits, releasing only 5 unused credits.
			change(5, -15)
			a, err := r.CreditAccount("buyer")
			want := int64(10)
			if expired {
				want = 0
			}
			if err != nil || a.AvailableMicrocredits != want || a.ReservedMicrocredits != 0 {
				t.Fatalf("account=%+v want=%d err=%v", a, want, err)
			}
			// A later manual refund cannot turn expired consumed credit into permanent credit.
			change(10, 0)
			a, err = r.CreditAccount("buyer")
			if !expired {
				want = 20
			}
			if err != nil || a.AvailableMicrocredits != want {
				t.Fatalf("refunded=%+v want=%d err=%v", a, want, err)
			}
		})
	}
}

func TestCheckinExpiryCannotFundPermanentTransfers(t *testing.T) {
	r := setupBillingPoolTestRepo(t)
	seedExpiringCheckin(t, r, 20, time.Now().Add(time.Hour))
	if err := r.db.Transaction(func(tx *gorm.DB) error { return requirePermanentCredits(tx, "buyer", 1) }); err == nil {
		t.Fatal("expiring credit became transferable")
	}
	if _, _, err := r.GrantCreditsOnce("buyer", model.CreditLedgerPaymentTopup, 5, "topup", ""); err != nil {
		t.Fatal(err)
	}
	if err := r.db.Transaction(func(tx *gorm.DB) error { return requirePermanentCredits(tx, "buyer", 5) }); err != nil {
		t.Fatal(err)
	}
}

func TestWalletCheckinBalanceExcludesSpentExpiredAndOtherUsers(t *testing.T) {
	r := setupBillingPoolTestRepo(t)
	if _, _, err := r.GrantCreditsOnce("buyer", model.CreditLedgerPaymentTopup, 100, "topup", ""); err != nil {
		t.Fatal(err)
	}
	seedExpiringCheckin(t, r, 20, time.Now().Add(time.Hour))
	if _, err := r.AdjustCredits("buyer", "admin", -5, ""); err != nil {
		t.Fatal(err)
	}
	expired := time.Now().Add(-time.Hour)
	seedExpiringCheckin(t, r, 7, expired)
	if _, _, err := r.GrantCreditsOnce("buyer", model.CreditLedgerCheckinBonus, 3, "permanent", ""); err != nil {
		t.Fatal(err)
	}
	future := time.Now().Add(time.Hour)
	if _, _, err := r.GrantCreditsOnce("other", model.CreditLedgerCheckinBonus, 50, "other", "", &future); err != nil {
		t.Fatal(err)
	}
	account, amount, err := r.CreditAccountWithCheckinBalance("buyer")
	if err != nil || account.AvailableMicrocredits != 118 || amount != 15 {
		t.Fatalf("account=%+v checkin=%d err=%v", account, amount, err)
	}
	order := model.BillingOrder{ID: "reserved-checkin", UserID: "buyer", BillingAccountID: model.PersonalCreditAccountID("buyer")}
	if err := r.db.Transaction(func(tx *gorm.DB) error {
		_, err := applyAccountPoolDeltas(tx, order, poolAllocation{General: -3}, poolAllocation{General: 3}, true, true)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	account, amount, err = r.CreditAccountWithCheckinBalance("buyer")
	if err != nil || account.AvailableMicrocredits != 115 || account.ReservedMicrocredits != 3 || amount != 12 {
		t.Fatalf("reserved account=%+v checkin=%d err=%v", account, amount, err)
	}
	account, amount, err = r.CreditAccountWithCheckinBalance("empty")
	if err != nil || account.AvailableMicrocredits != 0 || amount != 0 {
		t.Fatalf("empty account=%+v checkin=%d err=%v", account, amount, err)
	}
}
