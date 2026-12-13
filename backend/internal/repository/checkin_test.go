package repository

import (
	"infinite-canvas/backend/internal/model"
	"testing"
	"time"
)

func TestPaymentSnapshotsAndActivatesCheckinOnce(t *testing.T) {
	db := openPaymentTestDB(t)
	r := New(db)
	p := model.TopupProduct{ID: "checkin", Name: "Entry", Enabled: true, AmountFen: 990, CreditsMicrocredits: 1_000_000, CheckinTerms: model.CheckinTerms{DailyCheckinMicrocredits: 200_000, CheckinDurationDays: 30, CheckinCreditExpiryDays: 3}}
	if err := db.Create(&p).Error; err != nil {
		t.Fatal(err)
	}
	order := &model.PaymentOrder{ID: "checkin", UserID: "buyer", ProductID: p.ID, MerchantOrderNo: "checkin", IdempotencyKey: "checkin", ProviderID: "gateway", AmountFen: 990, Currency: "CNY", CreditsMicrocredits: p.CreditsMicrocredits, Status: model.PaymentOrderPending}
	order, _, err := r.CreatePaymentOrderWithProductReservation(order)
	if err != nil {
		t.Fatal(err)
	}
	if order.CheckinTerms != p.CheckinTerms {
		t.Fatalf("missing snapshot: %+v", order)
	}
	if err := db.Model(&p).Updates(map[string]any{"daily_checkin_microcredits": 600_000, "checkin_duration_days": 7, "checkin_credit_expiry_days": 1, "enabled": false}).Error; err != nil {
		t.Fatal(err)
	}
	evidence := PaymentEvidence{ProviderTradeNo: "trade", AmountFen: 990, Currency: "CNY"}
	paid, granted, err := r.CompletePaymentOrder("gateway", "checkin", evidence)
	if err != nil || !granted {
		t.Fatalf("payment: %v %v", granted, err)
	}
	if paid.CheckinStartsAt == nil || paid.CheckinEndsAt == nil || paid.CheckinEndsAt.Sub(*paid.CheckinStartsAt) != 30*24*time.Hour || paid.DailyCheckinMicrocredits != 200_000 || paid.CheckinCreditExpiryDays != 3 {
		t.Fatalf("terms changed: %+v", paid)
	}
	retry, granted, err := r.CompletePaymentOrder("gateway", "checkin", evidence)
	if err != nil || granted || !retry.CheckinEndsAt.Equal(*paid.CheckinEndsAt) {
		t.Fatalf("duplicate extended benefit: %+v %v %v", retry, granted, err)
	}
	amount, err := r.ActiveCheckinAmount("buyer", *paid.CheckinStartsAt)
	if err != nil || amount != 200_000 {
		t.Fatalf("amount=%d %v", amount, err)
	}
}
