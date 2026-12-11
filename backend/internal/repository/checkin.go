package repository

import (
	"infinite-canvas/backend/internal/model"
	"time"
)

func (r *Repository) ActiveCheckinAmount(userID string, now time.Time) (int64, error) {
	var amount int64
	err := r.db.Model(&model.PaymentOrder{}).Select("COALESCE(MAX(daily_checkin_microcredits), 0)").
		Where("user_id = ? AND status = ? AND checkin_starts_at <= ? AND checkin_ends_at > ?", userID, model.PaymentOrderCredited, now.UTC(), now.UTC()).Scan(&amount).Error
	return amount, err
}
