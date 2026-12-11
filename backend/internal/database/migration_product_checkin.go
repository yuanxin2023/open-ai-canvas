package database

import (
	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
)

func migrateProductCheckin(tx *gorm.DB) error {
	for _, item := range []struct {
		entity any
		fields []string
	}{
		{&model.TopupProduct{}, []string{"DailyCheckinMicrocredits", "CheckinDurationDays"}},
		{&model.PaymentOrder{}, []string{"DailyCheckinMicrocredits", "CheckinDurationDays", "CheckinStartsAt", "CheckinEndsAt"}},
	} {
		for _, field := range item.fields {
			if !tx.Migrator().HasColumn(item.entity, field) {
				if err := tx.Migrator().AddColumn(item.entity, field); err != nil {
					return err
				}
			}
		}
	}
	if !tx.Migrator().HasIndex(&model.PaymentOrder{}, "CheckinEndsAt") {
		return tx.Migrator().CreateIndex(&model.PaymentOrder{}, "CheckinEndsAt")
	}
	return nil
}
