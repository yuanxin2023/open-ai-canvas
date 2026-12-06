package database

import (
	"fmt"
	"reflect"
	"testing"
)

func TestSplitOfficialMigrationLedger(t *testing.T) {
	for _, damaged := range []string{"missing_catalog", "catalog_checksum", "primary_checksum"} {
		t.Run(damaged, func(t *testing.T) {
			db, err := Open(Config{Driver: "sqlite", DSN: fmt.Sprintf("file:split-official-%s?mode=memory&cache=shared", damaged)})
			if err != nil {
				t.Fatal(err)
			}
			connection, err := db.DB()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = connection.Close() })
			if err := MigrateSchema(db); err != nil {
				t.Fatal(err)
			}
			var original []schemaMigration
			if err := db.Order("version").Find(&original).Error; err != nil {
				t.Fatal(err)
			}
			if int64(len(original)) != CurrentSchemaVersion {
				t.Fatalf("primary ledger: %d", len(original))
			}
			switch damaged {
			case "missing_catalog":
				if err := db.Exec("DELETE FROM yingce_schema_migrations").Error; err != nil {
					t.Fatal(err)
				}
			case "catalog_checksum":
				if err := db.Exec("UPDATE yingce_schema_migrations SET checksum = 'wrong' WHERE version = 2").Error; err != nil {
					t.Fatal(err)
				}
			case "primary_checksum":
				if err := db.Exec("UPDATE schema_migrations SET checksum = 'wrong' WHERE version = 90").Error; err != nil {
					t.Fatal(err)
				}
				original[89].Checksum = "wrong"
			}
			if err := RequireSchemaVersion(db); err == nil {
				t.Fatal("incomplete or corrupt ledger accepted")
			}
			for run := 0; run < 2; run++ {
				err := MigrateSchema(db)
				if damaged == "missing_catalog" {
					if err != nil {
						t.Fatal(err)
					}
					status, err := ReadSchemaStatus(db)
					if err != nil || !status.Ready || status.Current != CurrentSchemaVersion || status.YingceCurrent != int64(len(yingceSchemaMigrations)) || status.YingceExpected != int64(len(yingceSchemaMigrations)) {
						t.Fatalf("catalog recovery: %#v %v", status, err)
					}
					if err := RequireSchemaVersion(db); err != nil {
						t.Fatal(err)
					}
				} else if err == nil {
					t.Fatal("checksum mismatch repaired without authorization")
				}
				var actual []schemaMigration
				if err := db.Order("version").Find(&actual).Error; err != nil {
					t.Fatal(err)
				}
				if !reflect.DeepEqual(original, actual) {
					t.Fatalf("primary history changed on run %d", run+1)
				}
			}
			if damaged == "catalog_checksum" {
				var row yingceSchemaMigration
				if err := db.First(&row, "version = ?", 2).Error; err != nil || row.Checksum != "wrong" {
					t.Fatalf("corrupt catalog row was overwritten: %#v %v", row, err)
				}
			}
		})
	}
}
