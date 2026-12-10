package database

import (
	"infinite-canvas/backend/internal/model"

	"gorm.io/gorm"
)

// Historical migrations retain these table definitions; retired content is no
// longer seeded or served. Resource objects remain subject to normal reference checks.
func retireCuratedInspirations(tx *gorm.DB) error {
	for _, entity := range []any{&model.Inspiration{}, &model.InspirationCatalogRecord{}, &model.InspirationCoverDraft{}} {
		if !tx.Migrator().HasTable(entity) {
			continue
		}
		if err := tx.Session(&gorm.Session{AllowGlobalUpdate: true}).Delete(entity).Error; err != nil {
			return err
		}
	}
	if tx.Migrator().HasTable(&model.AdminPermissionGrant{}) {
		return tx.Where("permission = ?", "admin.content.inspirations").Delete(&model.AdminPermissionGrant{}).Error
	}
	return nil
}
