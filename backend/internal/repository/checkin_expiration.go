package repository

import (
	"encoding/json"
	"errors"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"infinite-canvas/backend/internal/model"
)

const checkinExpirationType model.CreditLedgerType = "checkin_expire"

func (r *Repository) CreditAccountWithCheckinBalance(userID string) (*model.CreditAccount, int64, error) {
	account := &model.CreditAccount{UserID: userID}
	var amount int64
	err := r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(account).Error; err != nil {
			return err
		}
		now := time.Now()
		if err := expireCheckinCredits(tx, userID, now); err != nil {
			return err
		}
		if err := tx.First(account, "user_id = ?", userID).Error; err != nil {
			return err
		}
		return tx.Model(&model.CreditLedgerEntry{}).Select("COALESCE(SUM(checkin_remaining_microcredits), 0)").
			Where("user_id = ? AND type = ? AND checkin_expires_at > ? AND checkin_remaining_microcredits > 0", userID, model.CreditLedgerCheckinBonus, now).Scan(&amount).Error
	})
	return account, amount, err
}

type checkinAllocation struct {
	Reserved int64 `json:"reserved"`
	Consumed int64 `json:"consumed"`
}

func lockCheckinAccount(tx *gorm.DB, userID string) error {
	if tx.Dialector.Name() == "sqlite" {
		if err := tx.Model(&model.CreditAccount{}).Where("user_id = ?", userID).UpdateColumn("version", gorm.Expr("version")).Error; err != nil {
			return err
		}
	}
	var account model.CreditAccount
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&account, "user_id = ?", userID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil
	}
	return err
}

// All lot mutations share the account lock with billing. Reserved rewards retain
// their original deadline; only the unused refund returns to the expiring lot.
func adjustCheckinLots(tx *gorm.DB, userID, orderID string, availableDelta, reservedDelta int64) error {
	if err := lockCheckinAccount(tx, userID); err != nil {
		return err
	}
	var lots []model.CreditLedgerEntry
	query := tx.Where("user_id = ? AND type = ? AND checkin_expires_at IS NOT NULL", userID, model.CreditLedgerCheckinBonus)
	if orderID == "" {
		query = query.Where("checkin_remaining_microcredits > 0")
	} else {
		key, err := json.Marshal(orderID)
		if err != nil {
			return err
		}
		query = query.Where("checkin_remaining_microcredits > 0 OR checkin_allocations LIKE ?", "%"+string(key)+":%")
	}
	if err := query.Order("checkin_expires_at, id").Find(&lots).Error; err != nil {
		return err
	}
	take := max(-availableDelta, int64(0))
	release := max(-reservedDelta, int64(0))
	consumeReserved := max(release-max(availableDelta, int64(0)), int64(0))
	refundConsumed := int64(0)
	if reservedDelta == 0 {
		refundConsumed = max(availableDelta, int64(0))
	}
	for _, lot := range lots {
		allocations := map[string]checkinAllocation{}
		if err := json.Unmarshal([]byte(lot.CheckinAllocations), &allocations); err != nil {
			return err
		}
		allocation := allocations[orderID]
		if orderID != "" {
			used := min(allocation.Reserved, consumeReserved)
			allocation.Reserved -= used
			allocation.Consumed += used
			consumeReserved -= used
			release -= used
			returned := min(allocation.Reserved, release)
			allocation.Reserved -= returned
			lot.CheckinRemainingMicrocredits += returned
			release -= returned
			returned = min(allocation.Consumed, refundConsumed)
			allocation.Consumed -= returned
			lot.CheckinRemainingMicrocredits += returned
			refundConsumed -= returned
		}
		used := min(lot.CheckinRemainingMicrocredits, take)
		lot.CheckinRemainingMicrocredits -= used
		take -= used
		if orderID != "" {
			if reservedDelta > 0 {
				allocation.Reserved += used
			} else {
				allocation.Consumed += used
			}
			if allocation.Reserved != 0 || allocation.Consumed != 0 {
				allocations[orderID] = allocation
			} else {
				delete(allocations, orderID)
			}
		}
		encoded, err := json.Marshal(allocations)
		if err != nil {
			return err
		}
		if err := tx.Model(&lot).Updates(map[string]any{"checkin_remaining_microcredits": lot.CheckinRemainingMicrocredits, "checkin_allocations": string(encoded)}).Error; err != nil {
			return err
		}
	}
	return nil
}

func expireCheckinCredits(tx *gorm.DB, userID string, now time.Time) error {
	if err := lockCheckinAccount(tx, userID); err != nil {
		return err
	}
	var lots []model.CreditLedgerEntry
	if err := tx.Where("user_id = ? AND type = ? AND checkin_expires_at <= ? AND checkin_remaining_microcredits > 0", userID, model.CreditLedgerCheckinBonus, now).Order("checkin_expires_at, id").Find(&lots).Error; err != nil {
		return err
	}
	for _, lot := range lots {
		amount := lot.CheckinRemainingMicrocredits
		if err := tx.Model(&lot).Update("checkin_remaining_microcredits", 0).Error; err != nil {
			return err
		}
		if err := tx.Model(&model.CreditAccount{}).Where("user_id = ?", userID).Updates(map[string]any{"available_microcredits": gorm.Expr("available_microcredits - ?", amount), "version": gorm.Expr("version + 1"), "updated_at": now}).Error; err != nil {
			return err
		}
		var account model.CreditAccount
		if err := tx.First(&account, "user_id = ?", userID).Error; err != nil {
			return err
		}
		if err := tx.Create(&model.CreditLedgerEntry{ID: newRepositoryID(), UserID: userID, Type: checkinExpirationType, AmountMicrocredits: -amount, AvailableDeltaMicrocredits: -amount, AvailableAfterMicrocredits: account.AvailableMicrocredits, SettledBalanceAfterMicrocredits: account.SettledBalanceSnapshot(), ReservedAfterMicrocredits: account.ReservedMicrocredits, Note: "签到积分到期清除", CreatedAt: now}).Error; err != nil {
			return err
		}
	}
	return nil
}

func (r *Repository) ExpireCheckinCredits(userID string, now time.Time) error {
	return r.db.Transaction(func(tx *gorm.DB) error { return expireCheckinCredits(tx, userID, now) })
}

func (r *Repository) ExpireDueCheckinCredits(now time.Time) error {
	var users []string
	if err := r.db.Model(&model.CreditLedgerEntry{}).Distinct("user_id").Where("type = ? AND checkin_expires_at <= ? AND checkin_remaining_microcredits > 0", model.CreditLedgerCheckinBonus, now).Limit(100).Pluck("user_id", &users).Error; err != nil {
		return err
	}
	for _, user := range users {
		if err := r.ExpireCheckinCredits(user, now); err != nil {
			return err
		}
	}
	return nil
}

// Transfers and redeem-code funding cannot turn expiring rewards into permanent credit.
func requirePermanentCredits(tx *gorm.DB, userID string, amount int64) error {
	if err := expireCheckinCredits(tx, userID, time.Now()); err != nil {
		return err
	}
	var bonus int64
	if err := tx.Model(&model.CreditLedgerEntry{}).Select("COALESCE(SUM(checkin_remaining_microcredits), 0)").Where("user_id = ? AND type = ? AND checkin_expires_at IS NOT NULL", userID, model.CreditLedgerCheckinBonus).Scan(&bonus).Error; err != nil {
		return err
	}
	var account model.CreditAccount
	if err := tx.First(&account, "user_id = ?", userID).Error; err != nil {
		return err
	}
	if account.AvailableMicrocredits-bonus < amount {
		return ErrInsufficientCredits
	}
	return nil
}
