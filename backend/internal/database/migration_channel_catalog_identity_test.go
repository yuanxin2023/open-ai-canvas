package database

import (
	"os"
	"reflect"
	"testing"

	"infinite-canvas/backend/internal/model"
)

func TestChannelCatalogModelIdentityUpgradesSchema148(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			if driver == "postgres" && os.Getenv("CANVAS_TEST_POSTGRES_DSN") == "" {
				t.Skip("set CANVAS_TEST_POSTGRES_DSN to an isolated test database")
			}
			t.Setenv("CANVAS_TEST_MIGRATION_DRIVER", driver)
			for _, existing := range []bool{false, true} {
				name := "missing_column"
				if existing {
					name = "existing_identity"
				}
				t.Run(name, func(t *testing.T) {
					db := isolatedMigrationDB(t)
					if err := MigrateSchema(db); err != nil {
						t.Fatal(err)
					}
					row := model.ChannelModel{ID: "MODEL_catalog", ChannelID: "CHANNEL_catalog", ModelKey: "operator-model", CatalogModelKey: "provider-model", PriceVersion: 7, InputTokenPriceMicrocredits: 12345}
					if err := db.Create(&row).Error; err != nil {
						t.Fatal(err)
					}
					if err := db.First(&row, "id = ?", row.ID).Error; err != nil {
						t.Fatal(err)
					}
					if !existing {
						if err := db.Migrator().DropColumn(&model.ChannelModel{}, "CatalogModelKey"); err != nil {
							t.Fatal(err)
						}
						row.CatalogModelKey = ""
					}
					if err := db.Where("version >= ?", 149).Delete(&schemaMigration{}).Error; err != nil {
						t.Fatal(err)
					}
					status, err := ReadSchemaStatus(db)
					if err != nil || status.Current != 148 || status.Ready {
						t.Fatalf("source schema: %+v err=%v", status, err)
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
					var after model.ChannelModel
					if err := db.First(&after, "id = ?", row.ID).Error; err != nil {
						t.Fatal(err)
					}
					if !reflect.DeepEqual(row, after) {
						t.Fatalf("migration changed model data: before=%+v after=%+v", row, after)
					}
					var records []schemaMigration
					if err := db.Order("version").Find(&records).Error; err != nil {
						t.Fatal(err)
					}
					if int64(len(records)) != CurrentSchemaVersion || len(records) <= len(before) || !reflect.DeepEqual(before, records[:len(before)]) {
						t.Fatal("migration changed historical records or applied twice")
					}
					last := records[len(before)]
					item := migrationNamed(t, "channel_catalog_model_identity")
					if last.Version != 149 || last.Name != item.name || last.Checksum != item.checksum || last.AppliedAt.IsZero() {
						t.Fatalf("unexpected repair migration: %+v", last)
					}
					for _, source := range []string{"", "provider-created"} {
						created := model.ChannelModel{ID: "MODEL_new_" + source, ChannelID: "CHANNEL_catalog", ModelKey: "new-" + source, CatalogModelKey: source}
						if err := db.Create(&created).Error; err != nil {
							t.Fatalf("insert model after upgrade: %v", err)
						}
						var stored model.ChannelModel
						if err := db.First(&stored, "id = ?", created.ID).Error; err != nil {
							t.Fatal(err)
						}
						if stored.CatalogModelKey != source {
							t.Fatalf("new model source = %q, want %q", stored.CatalogModelKey, source)
						}
					}
				})
			}
		})
	}
}
