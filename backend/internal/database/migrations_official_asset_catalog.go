package database

import (
	"errors"
	"fmt"
	"time"

	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
)

type yingceSchemaMigration schemaMigration

func (yingceSchemaMigration) TableName() string { return "yingce_schema_migrations" }

var yingceSchemaMigrations = []migration{
	{version: 1, name: "official_assets", checksum: "sha256:official-assets-v61-20261026", apply: func(tx *gorm.DB) error { return tx.AutoMigrate(&model.OfficialAsset{}, &model.OfficialAssetImport{}) }},
	{version: 2, name: "official_asset_recommendations", checksum: "sha256:official-asset-recommendations-v62-20261027", apply: func(tx *gorm.DB) error { return tx.AutoMigrate(&model.OfficialAssetRecommendation{}) }},
	{version: 3, name: "official_character_snapshots", checksum: "sha256:official-character-snapshots-v63-20261029", apply: func(tx *gorm.DB) error {
		return tx.AutoMigrate(&model.OfficialAssetRecommendation{}, &model.OfficialAsset{})
	}},
	{version: 4, name: "official_recommendation_consent", checksum: "sha256:official-recommendation-consent-v64-20261031", apply: func(tx *gorm.DB) error { return tx.AutoMigrate(&model.OfficialAssetRecommendation{}) }},
	{version: 5, name: "membership_cards", checksum: "sha256:yingce-membership-cards-v1", apply: migrateMembershipCards},
	{version: 6, name: "product_checkin", checksum: "sha256:yingce-product-checkin-v1", apply: migrateProductCheckin},
	{version: 7, name: "product_deletion", checksum: "sha256:yingce-product-deletion-v1", apply: func(tx *gorm.DB) error {
		if !tx.Migrator().HasColumn(&model.TopupProduct{}, "DeletedAt") {
			if err := tx.Migrator().AddColumn(&model.TopupProduct{}, "DeletedAt"); err != nil {
				return err
			}
		}
		if !tx.Migrator().HasIndex(&model.TopupProduct{}, "DeletedAt") {
			return tx.Migrator().CreateIndex(&model.TopupProduct{}, "DeletedAt")
		}
		return nil
	}},
	{version: 8, name: "checkin_credit_expiration", checksum: "sha256:yingce-checkin-credit-expiration-v1", apply: migrateCheckinExpiration},
	{version: 9, name: "hide_closed_payment_orders", checksum: "sha256:yingce-hide-closed-payment-orders-v1", apply: func(tx *gorm.DB) error {
		if tx.Migrator().HasColumn(&model.PaymentOrder{}, "UserHiddenAt") {
			return nil
		}
		return tx.Migrator().AddColumn(&model.PaymentOrder{}, "UserHiddenAt")
	}},
	{version: 10, name: "admin_hide_closed_payment_orders", checksum: "sha256:yingce-admin-hide-closed-payment-orders-v1", apply: func(tx *gorm.DB) error {
		if !tx.Migrator().HasColumn(&model.PaymentOrder{}, "AdminHiddenAt") {
			if err := tx.Migrator().AddColumn(&model.PaymentOrder{}, "AdminHiddenAt"); err != nil {
				return err
			}
		}
		if !tx.Migrator().HasIndex(&model.PaymentOrder{}, "AdminHiddenAt") {
			return tx.Migrator().CreateIndex(&model.PaymentOrder{}, "AdminHiddenAt")
		}
		return nil
	}},
}

// The independent catalog ledger never moves or renumbers the site's primary history.
func migrateOfficialAssetCatalog(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&yingceSchemaMigration{}); err != nil {
		return err
	}
	current, _, err := readOfficialAssetSchemaStatus(tx)
	if err != nil {
		return err
	}
	for _, item := range yingceSchemaMigrations {
		if item.version <= current {
			continue
		}
		if err := item.apply(tx); err != nil {
			return fmt.Errorf("执行附加目录迁移 %d（%s）：%w", item.version, item.name, err)
		}
		record := yingceSchemaMigration{Version: item.version, Name: item.name, Checksum: item.checksum, AppliedAt: time.Now().UTC()}
		if err := tx.Create(&record).Error; err != nil {
			return err
		}
	}
	return nil
}

func readOfficialAssetSchemaStatus(db *gorm.DB) (int64, bool, error) {
	if !db.Migrator().HasTable(&yingceSchemaMigration{}) {
		return 0, false, nil
	}
	var records []yingceSchemaMigration
	if err := db.Order("version ASC").Find(&records).Error; err != nil {
		return 0, false, err
	}
	if len(records) > len(yingceSchemaMigrations) {
		return 0, false, errors.New("附加目录迁移版本高于程序支持范围")
	}
	var current int64
	for i, record := range records {
		expected := yingceSchemaMigrations[i]
		if record.Version != expected.version {
			return current, false, errors.New("附加目录迁移账本不连续，停止升级")
		}
		if err := validateMigrationRecord(schemaMigration(record), expected); err != nil {
			return current, false, err
		}
		current = record.Version
	}
	return current, len(records) == len(yingceSchemaMigrations), nil
}
