package app

import (
	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/repository"
	"testing"
	"time"
)

func TestProductCheckinExpirySnapshotAndTieBreak(t *testing.T) {
	db := newBulkUserTestDB(t)
	s := &Service{repo: repository.New(db)}
	now := time.Now().UTC()
	start, end := now.Add(-time.Hour), now.Add(time.Hour)
	for _, item := range []struct {
		id     string
		amount int64
		days   int
	}{{"short", 200000, 1}, {"long", 200000, 7}, {"permanent", 200000, 0}, {"higher", 300000, 3}} {
		order := model.PaymentOrder{ID: item.id, UserID: "buyer", MerchantOrderNo: item.id, IdempotencyKey: item.id, Status: model.PaymentOrderCredited, CheckinTerms: model.CheckinTerms{DailyCheckinMicrocredits: item.amount, CheckinDurationDays: 30, CheckinCreditExpiryDays: item.days}, CheckinStartsAt: &start, CheckinEndsAt: &end}
		if err := db.Create(&order).Error; err != nil {
			t.Fatal(err)
		}
	}
	terms, err := s.repo.ActiveCheckinTerms("buyer", now)
	if err != nil || terms.DailyCheckinMicrocredits != 300000 || terms.CheckinCreditExpiryDays != 3 {
		t.Fatalf("terms=%+v err=%v", terms, err)
	}
	_, granted, err := s.CheckinCredits(&model.User{ID: "buyer"})
	if err != nil || !granted {
		t.Fatalf("grant=%v err=%v", granted, err)
	}
	var entry model.CreditLedgerEntry
	if err := db.Where("type = ?", model.CreditLedgerCheckinBonus).First(&entry).Error; err != nil {
		t.Fatal(err)
	}
	if entry.CheckinExpiresAt == nil || entry.CheckinExpiresAt.Sub(now) < 72*time.Hour || entry.CheckinRemainingMicrocredits != 300000 {
		t.Fatalf("snapshot=%+v", entry)
	}
	if err := db.Model(&model.PaymentOrder{}).Where("id = ?", "higher").Update("checkin_ends_at", now).Error; err != nil {
		t.Fatal(err)
	}
	terms, err = s.repo.ActiveCheckinTerms("buyer", now)
	if err != nil || terms.CheckinCreditExpiryDays != 0 {
		t.Fatalf("tie terms=%+v err=%v", terms, err)
	}
	for _, days := range []int{-1, 3651} {
		if validateCheckinTerms(model.CheckinTerms{DailyCheckinMicrocredits: 10000, CheckinDurationDays: 30, CheckinCreditExpiryDays: days}) == nil {
			t.Fatalf("accepted expiry %d", days)
		}
	}
}
