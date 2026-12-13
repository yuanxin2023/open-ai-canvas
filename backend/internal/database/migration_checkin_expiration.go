package database

import (
	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
)

func migrateCheckinExpiration(tx *gorm.DB) error {
	for _, item := range []struct {
		entity any
		fields []string
	}{
		{&model.TopupProduct{}, []string{"CheckinCreditExpiryDays"}},
		{&model.PaymentOrder{}, []string{"CheckinCreditExpiryDays"}},
		{&model.CreditLedgerEntry{}, []string{"CheckinExpiresAt", "CheckinRemainingMicrocredits", "CheckinAllocations"}},
	} {
		for _, field := range item.fields {
			if !tx.Migrator().HasColumn(item.entity, field) {
				if err := tx.Migrator().AddColumn(item.entity, field); err != nil {
					return err
				}
			}
		}
	}
	if !tx.Migrator().HasIndex(&model.CreditLedgerEntry{}, "CheckinExpiresAt") {
		return tx.Migrator().CreateIndex(&model.CreditLedgerEntry{}, "CheckinExpiresAt")
	}
	return nil
}
