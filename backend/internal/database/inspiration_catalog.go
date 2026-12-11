package database

import (
	"infinite-canvas/backend/internal/model"

	"gorm.io/gorm"
)

// The historical migration creates the retired tables before schema 150 clears them.
func migrateInspirationCatalog(tx *gorm.DB) error {
	return tx.AutoMigrate(&model.Inspiration{}, &model.InspirationCatalogRecord{})
}
