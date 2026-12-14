package database

import (
	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
)

func migrateCanvasTransfer(tx *gorm.DB) error {
	return tx.AutoMigrate(&model.CanvasTransferExport{}, &model.CanvasTransferImport{})
}
