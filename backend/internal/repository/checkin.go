package repository

import (
	"infinite-canvas/backend/internal/model"
	"time"
)

func (r *Repository) ActiveCheckinAmount(userID string, now time.Time) (int64, error) {
	terms, err := r.ActiveCheckinTerms(userID, now)
	return terms.DailyCheckinMicrocredits, err
}

func (r *Repository) ActiveCheckinTerms(userID string, now time.Time) (model.CheckinTerms, error) {
	var rows []model.PaymentOrder
	err := r.db.Select("daily_checkin_microcredits", "checkin_duration_days", "checkin_credit_expiry_days").
		Where("user_id = ? AND status = ? AND checkin_starts_at <= ? AND checkin_ends_at > ?", userID, model.PaymentOrderCredited, now.UTC(), now.UTC()).
		Order("daily_checkin_microcredits DESC, CASE WHEN checkin_credit_expiry_days = 0 THEN 1 ELSE 0 END DESC, checkin_credit_expiry_days DESC, id ASC").Limit(1).Find(&rows).Error
	if len(rows) == 0 {
		return model.CheckinTerms{}, err
	}
	return rows[0].CheckinTerms, err
}
