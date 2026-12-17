package database

import (
	"reflect"
	"strconv"
	"testing"
	"time"

	"infinite-canvas/backend/internal/model"

	"gorm.io/gorm"
)

func walletFirstDatabase(t *testing.T, through int) *gorm.DB {
	t.Helper()
	db := isolatedMigrationDB(t)
	if err := MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	if err := db.Where("version >= ?", 151).Delete(&schemaMigration{}).Error; err != nil {
		t.Fatal(err)
	}
	for index, item := range walletBalanceMigrations()[:through-150] {
		if err := db.Create(&schemaMigration{Version: int64(151 + index), Name: item.name, Checksum: item.checksum, AppliedAt: time.Date(2026, 12, 16, 0, 0, index, 0, time.UTC)}).Error; err != nil {
			t.Fatal(err)
		}
	}
	return db
}

func TestWalletFirstMigrationPreservesLedgerAndResource(t *testing.T) {
	for _, through := range []int{151, 152} {
		t.Run(strconv.Itoa(through), func(t *testing.T) {
			db := walletFirstDatabase(t, through)
			available, settled := int64(149), int64(153)
			entry := model.CreditLedgerEntry{ID: "kept-ledger", UserID: "owner", Type: "topup", AmountMicrocredits: 153, TotalAvailableAfterMicrocredits: &available, SettledBalanceAfterMicrocredits: &settled}
			resource := model.Resource{ID: "kept-resource", UserID: "owner", Kind: "image", Provider: "local", ObjectKey: "original.png", Status: model.ResourceStatusReady, Size: 123}
			if err := db.Create(&entry).Error; err != nil {
				t.Fatal(err)
			}
			if err := db.First(&entry, "id = ?", entry.ID).Error; err != nil {
				t.Fatal(err)
			}
			if err := db.Create(&resource).Error; err != nil {
				t.Fatal(err)
			}
			var before []schemaMigration
			if err := db.Order("version").Find(&before).Error; err != nil {
				t.Fatal(err)
			}
			for range 2 {
				if err := MigrateSchema(db); err != nil {
					t.Fatal(err)
				}
				if err := RequireSchemaVersion(db); err != nil {
					t.Fatal(err)
				}
			}
			var records []schemaMigration
			if err := db.Order("version").Find(&records).Error; err != nil {
				t.Fatal(err)
			}
			if len(records) != int(CurrentSchemaVersion) || !reflect.DeepEqual(before, records[:len(before)]) {
				t.Fatal("applied migration records changed")
			}
			if records[152].Name != "resource_objects" || records[156].Name != "database_backup_jobs" {
				t.Fatal("upstream migrations did not follow the historical wallet prefix")
			}
			var after model.CreditLedgerEntry
			if err := db.First(&after, "id = ?", entry.ID).Error; err != nil || !reflect.DeepEqual(entry, after) {
				t.Fatalf("wallet ledger or balance changed: %+v, %v", after, err)
			}
			var linked model.Resource
			if err := db.First(&linked, "id = ?", resource.ID).Error; err != nil || linked.ObjectID == "" || linked.ObjectKey != resource.ObjectKey || linked.Size != resource.Size {
				t.Fatalf("resource mapping failed: %+v, %v", linked, err)
			}
		})
	}
}

func TestWalletFirstMigrationRejectsChangedIdentity(t *testing.T) {
	for _, version := range []int{151, 152} {
		t.Run(strconv.Itoa(version), func(t *testing.T) {
			db := walletFirstDatabase(t, 152)
			if err := db.Model(&schemaMigration{}).Where("version = ?", version).Update("checksum", "unknown").Error; err != nil {
				t.Fatal(err)
			}
			var before, after []schemaMigration
			if err := db.Order("version").Find(&before).Error; err != nil {
				t.Fatal(err)
			}
			if err := MigrateSchema(db); err == nil {
				t.Fatal("changed wallet history was accepted")
			}
			if err := db.Order("version").Find(&after).Error; err != nil || !reflect.DeepEqual(before, after) {
				t.Fatalf("rejected upgrade changed migration records: %v", err)
			}
		})
	}
}
