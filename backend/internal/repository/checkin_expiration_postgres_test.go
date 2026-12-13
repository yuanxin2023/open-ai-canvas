package repository

import (
	"gorm.io/gorm"
	"infinite-canvas/backend/internal/database"
	"infinite-canvas/backend/internal/model"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestCheckinExpirationPostgresConcurrency(t *testing.T) {
	dsn := os.Getenv("CHECKIN_EXPIRY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL rehearsal database")
	}
	db, err := database.Open(database.Config{Driver: "postgres", DSN: dsn})
	if err != nil {
		t.Fatal(err)
	}
	conn, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	var dbName string
	if err := db.Raw("SELECT current_database()").Scan(&dbName).Error; err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(dbName, "checkin_expiry_rehearsal_") {
		t.Fatal("requires a dedicated checkin expiry rehearsal database")
	}
	r := New(db)
	userID := newRepositoryID()
	if _, _, err := r.GrantCreditsOnce(userID, model.CreditLedgerPaymentTopup, 1000000, "topup:"+userID, ""); err != nil {
		t.Fatal(err)
	}
	expires := time.Now().Add(time.Hour)
	var granted atomic.Int32
	errs := make(chan error, 12)
	var wg sync.WaitGroup
	for range 12 {
		wg.Go(func() {
			_, ok, err := r.GrantCreditsOnce(userID, model.CreditLedgerCheckinBonus, 100000, "checkin:"+userID, "", &expires)
			if ok {
				granted.Add(1)
			}
			errs <- err
		})
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	if granted.Load() != 1 {
		t.Fatalf("grant count=%d", granted.Load())
	}
	order := model.BillingOrder{ID: newRepositoryID(), UserID: userID, BillingAccountID: model.PersonalCreditAccountID(userID)}
	if err := db.Transaction(func(tx *gorm.DB) error {
		_, err := applyAccountPoolDeltas(tx, order, poolAllocation{General: -70000}, poolAllocation{General: 70000}, true, true)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.CreditLedgerEntry{}).Where("user_id = ? AND type = ?", userID, model.CreditLedgerCheckinBonus).Update("checkin_expires_at", time.Now().Add(-time.Hour)).Error; err != nil {
		t.Fatal(err)
	}
	errs = make(chan error, 12)
	wg.Go(func() {
		errs <- db.Transaction(func(tx *gorm.DB) error {
			_, err := applyAccountPoolDeltas(tx, order, poolAllocation{General: 70000}, poolAllocation{General: -70000}, true, true)
			return err
		})
	})
	for range 11 {
		wg.Go(func() { errs <- r.ExpireCheckinCredits(userID, time.Now()) })
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	a, err := r.CreditAccount(userID)
	if err != nil || a.AvailableMicrocredits != 1000000 || a.ReservedMicrocredits != 0 {
		t.Fatalf("account=%+v err=%v", a, err)
	}
}
