package app

import (
	"testing"
	"time"

	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/repository"
)

func TestProductCheckinEntitlements(t *testing.T) {
	db := newBulkUserTestDB(t)
	svc := &Service{repo: repository.New(db)}
	if err := db.Create(&model.SystemSetting{Key: creditPolicySettingKey, ValueJSON: `{"signupBonusMicrocredits":0,"checkinBonusMicrocredits":9000000,"defaultMultiplierBasisPoints":10000}`}).Error; err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	start, end, past, future := now.Add(-time.Hour), now.Add(time.Hour), now.Add(-time.Minute), now.Add(time.Minute)
	for _, row := range []struct {
		id, user   string
		amount     int64
		status     model.PaymentOrderStatus
		start, end *time.Time
	}{
		{"entry", "buyer", 200_000, model.PaymentOrderCredited, &start, &end},
		{"basic", "buyer", 600_000, model.PaymentOrderCredited, &start, &end},
		{"expired", "buyer", 900_000, model.PaymentOrderCredited, &start, &past},
		{"future", "buyer", 900_000, model.PaymentOrderCredited, &future, &end},
		{"unpaid", "buyer", 900_000, model.PaymentOrderPending, &start, &end},
		{"other", "other", 1_000_000, model.PaymentOrderCredited, &start, &end},
	} {
		order := model.PaymentOrder{ID: row.id, MerchantOrderNo: row.id, IdempotencyKey: row.id, UserID: row.user, Status: row.status, CheckinTerms: model.CheckinTerms{DailyCheckinMicrocredits: row.amount, CheckinDurationDays: 1}, CheckinStartsAt: row.start, CheckinEndsAt: row.end}
		if err := db.Create(&order).Error; err != nil {
			t.Fatal(err)
		}
	}
	user := &model.User{ID: "buyer"}
	policy, err := svc.publicCreditPolicy(user.ID)
	if err != nil || policy.CheckinBonusMicrocredits != 600_000 {
		t.Fatalf("policy=%+v err=%v", policy, err)
	}
	for i := 0; i < 2; i++ {
		account, granted, err := svc.CheckinCredits(user)
		if err != nil || granted != (i == 0) || account.AvailableMicrocredits != 600_000 {
			t.Fatalf("checkin %d: %+v %v %v", i, account, granted, err)
		}
	}
	policy, err = svc.publicCreditPolicy(user.ID)
	if err != nil || !policy.CheckedInToday {
		t.Fatalf("checked policy=%+v %v", policy, err)
	}
	if _, granted, err := svc.CheckinCredits(&model.User{ID: "free"}); err == nil || granted {
		t.Fatal("free user received reward")
	}
	if _, granted, err := svc.CheckinCredits(&model.User{}); err == nil || granted {
		t.Fatal("empty user received reward")
	}
	amount, err := svc.repo.ActiveCheckinAmount(user.ID, end)
	if err != nil || amount != 0 {
		t.Fatalf("end boundary: %d %v", amount, err)
	}
	amount, err = svc.repo.ActiveCheckinAmount(user.ID, start)
	if err != nil || amount != 900_000 {
		t.Fatalf("start boundary: %d %v", amount, err)
	}
	if err := db.Model(&model.PaymentOrder{}).Where("id = ?", "basic").Update("checkin_ends_at", past).Error; err != nil {
		t.Fatal(err)
	}
	policy, err = svc.publicCreditPolicy(user.ID)
	if err != nil || policy.CheckinBonusMicrocredits != 200_000 || !policy.CheckedInToday {
		t.Fatalf("fallback after expiry: %+v %v", policy, err)
	}
	account, granted, err := svc.CheckinCredits(user)
	if err != nil || granted || account.AvailableMicrocredits != 600_000 {
		t.Fatalf("tier change granted twice: %+v %v %v", account, granted, err)
	}
}

func TestValidateProductCheckinTerms(t *testing.T) {
	for _, terms := range []model.CheckinTerms{{DailyCheckinMicrocredits: -1}, {DailyCheckinMicrocredits: 1, CheckinDurationDays: 1}, {DailyCheckinMicrocredits: 200_000}, {CheckinDurationDays: 30}, {DailyCheckinMicrocredits: 200_000, CheckinDurationDays: 3651}} {
		if validateCheckinTerms(terms) == nil {
			t.Fatalf("accepted invalid terms: %+v", terms)
		}
	}
	if err := validateCheckinTerms(model.CheckinTerms{DailyCheckinMicrocredits: 200_000, CheckinDurationDays: 30}); err != nil {
		t.Fatal(err)
	}
}
