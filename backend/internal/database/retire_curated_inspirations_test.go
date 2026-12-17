package database

import (
	"os"
	"reflect"
	"testing"
	"time"

	"infinite-canvas/backend/internal/model"
)

func TestRetireCuratedInspirationsUpgradeAndRepeat(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			if driver == "postgres" && os.Getenv("CANVAS_TEST_POSTGRES_DSN") == "" {
				t.Skip("set CANVAS_TEST_POSTGRES_DSN to an isolated test database")
			}
			t.Setenv("CANVAS_TEST_MIGRATION_DRIVER", driver)
			db := isolatedMigrationDB(t)
			if err := MigrateSchema(db); err != nil {
				t.Fatal(err)
			}
			personal := model.UserPrompt{ID: "personal", UserID: "owner", Title: "Personal", Prompt: "Keep this text"}
			feed := model.InspirationFeedEntry{ID: "seedance:keep", SourceID: "seedance", Mode: "image", Title: "Feed", Image: "https://example.com/feed.png", Prompt: "Keep feed", FirstSeenAt: time.Now()}
			resource := model.Resource{ID: "shared-cover", UserID: "owner", Kind: "image", ObjectKey: "shared.png", Status: model.ResourceStatusReady}
			for _, row := range []any{
				&personal, &feed, &resource,
				&model.Inspiration{ID: "retired", Title: "Retire", Prompt: "Remove this text", CoverResourceID: resource.ID},
				&model.InspirationCatalogRecord{CatalogKey: "catalog-key", InspirationID: "retired"},
				&model.InspirationCoverDraft{ResourceID: resource.ID, UserID: "owner"},
				&model.AdminPermissionGrant{UserID: "operator", Permission: "admin.content.inspirations"},
				&model.AdminPermissionGrant{UserID: "operator", Permission: model.AdminPermissionFeatures},
			} {
				if err := db.Create(row).Error; err != nil {
					t.Fatal(err)
				}
			}
			if err := db.Where("version >= ?", 150).Delete(&schemaMigration{}).Error; err != nil {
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
				for _, row := range []any{&model.Inspiration{}, &model.InspirationCatalogRecord{}, &model.InspirationCoverDraft{}} {
					var count int64
					if err := db.Model(row).Count(&count).Error; err != nil || count != 0 {
						t.Fatalf("retired content in %T: count=%d err=%v", row, count, err)
					}
				}
				var grants []model.AdminPermissionGrant
				if err := db.Find(&grants).Error; err != nil || len(grants) != 1 || grants[0].Permission != model.AdminPermissionFeatures {
					t.Fatalf("unexpected permission cleanup: %+v %v", grants, err)
				}
			}
			var after []schemaMigration
			if err := db.Order("version").Find(&after).Error; err != nil || int64(len(after)) != CurrentSchemaVersion || len(after) <= len(before) || !reflect.DeepEqual(before, after[:len(before)]) || after[len(before)].Name != "retire_curated_inspirations" {
				t.Fatalf("migration history changed: %v", err)
			}
			var keptPersonal model.UserPrompt
			var keptFeed model.InspirationFeedEntry
			var keptResource model.Resource
			if err := db.First(&keptPersonal, "id = ?", personal.ID).Error; err != nil || keptPersonal.Prompt != personal.Prompt {
				t.Fatalf("personal prompt changed: %v", err)
			}
			if err := db.First(&keptFeed, "id = ?", feed.ID).Error; err != nil || keptFeed.Prompt != feed.Prompt {
				t.Fatalf("feed changed: %v", err)
			}
			if err := db.First(&keptResource, "id = ?", resource.ID).Error; err != nil || keptResource.ObjectKey != resource.ObjectKey {
				t.Fatalf("shared resource changed: %v", err)
			}
		})
	}
}

func TestRetireCuratedInspirationsSkipsMissingLegacyTables(t *testing.T) {
	db := isolatedMigrationDB(t)
	if err := db.AutoMigrate(&model.Inspiration{}, &model.UserPrompt{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.Inspiration{ID: "retired", Prompt: "Remove"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.UserPrompt{ID: "personal", UserID: "owner", Prompt: "Keep"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Transaction(retireCuratedInspirations); err != nil {
		t.Fatal(err)
	}
	var count int64
	if err := db.Model(&model.Inspiration{}).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("retired records remain: %d %v", count, err)
	}
	var personal model.UserPrompt
	if err := db.First(&personal, "id = ?", "personal").Error; err != nil || personal.Prompt != "Keep" {
		t.Fatalf("personal prompt changed: %v", err)
	}
}
