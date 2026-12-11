package database

import (
	"infinite-canvas/backend/internal/model"
	"testing"
)

func TestProductCheckinMigrationPreservesHistory(t *testing.T) {
	db, err := Open(Config{Driver: "sqlite", DSN: "file:" + t.Name() + "?mode=memory&cache=shared"})
	if err != nil {
		t.Fatal(err)
	}
	conn, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	createPreMembershipTables(t, db)
	if err := db.Exec("INSERT INTO payment_orders VALUES ('old','credits',25000000)").Error; err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := migrateProductCheckin(db); err != nil {
			t.Fatal(err)
		}
	}
	var order model.PaymentOrder
	if err := db.Take(&order).Error; err != nil {
		t.Fatal(err)
	}
	if order.CreditsMicrocredits != 25000000 || order.DailyCheckinMicrocredits != 0 || order.CheckinDurationDays != 0 || order.CheckinStartsAt != nil || order.CheckinEndsAt != nil {
		t.Fatalf("history changed: %+v", order)
	}
}
