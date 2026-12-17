package database

import (
	"errors"
	"fmt"

	"infinite-canvas/backend/internal/model"

	"gorm.io/gorm"
)

func walletBalanceMigrations() []migration {
	return []migration{
		{version: 156, name: "wallet_available_balance_snapshot", checksum: "sha256:wallet-available-balance-snapshot-v151", apply: func(tx *gorm.DB) error {
			if tx.Migrator().HasColumn(&model.CreditLedgerEntry{}, "TotalAvailableAfterMicrocredits") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.CreditLedgerEntry{}, "TotalAvailableAfterMicrocredits")
		}},
		{version: 157, name: "wallet_settled_balance_snapshot", checksum: "sha256:wallet-settled-balance-snapshot-v152", apply: func(tx *gorm.DB) error {
			if tx.Migrator().HasColumn(&model.CreditLedgerEntry{}, "SettledBalanceAfterMicrocredits") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.CreditLedgerEntry{}, "SettledBalanceAfterMicrocredits")
		}},
	}
}

func walletFirstMigrationPlan(db *gorm.DB, plan []migration) ([]migration, error) {
	var applied schemaMigration
	err := db.First(&applied, "version = ?", 151).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return plan, nil
	}
	if err != nil {
		return nil, fmt.Errorf("读取数据库迁移 151：%w", err)
	}
	wallet := walletBalanceMigrations()
	if applied.Name != wallet[0].name {
		return plan, nil
	}
	if err := validateMigrationRecord(applied, wallet[0]); err != nil {
		return nil, err
	}

	// Preserve the applied wallet ledger at 151/152; only pending upstream
	// migrations move to 153-157. No recorded version, checksum or time changes.
	result := append([]migration(nil), plan[:150]...)
	for index, item := range wallet {
		item.version = int64(151 + index)
		result = append(result, item)
	}
	for _, item := range plan[150:155] {
		item.version += 2
		result = append(result, item)
	}
	return result, nil
}
