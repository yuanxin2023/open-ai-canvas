package database

import (
	"infinite-canvas/backend/internal/model"
	"testing"
)

func TestCheckinCreditExpirationMigrationPreservesHistory(t *testing.T) {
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
	if err := db.Exec("INSERT INTO credit_ledger_entries VALUES ('old', 25000000)").Error; err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := migrateCheckinExpiration(db); err != nil {
			t.Fatal(err)
		}
	}
	var entry model.CreditLedgerEntry
	if err := db.First(&entry, "id = ?", "old").Error; err != nil {
		t.Fatal(err)
	}
	if entry.AmountMicrocredits != 25000000 || entry.CheckinExpiresAt != nil || entry.CheckinRemainingMicrocredits != 0 || entry.CheckinAllocations != "{}" {
		t.Fatalf("history changed: %+v", entry)
	}
}
