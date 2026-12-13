package model

// CheckinTerms 保存商品与订单的签到权益快照，0 表示不提供权益。
type CheckinTerms struct {
	DailyCheckinMicrocredits int64 `json:"dailyCheckinMicrocredits" gorm:"not null;default:0"`
	CheckinDurationDays      int   `json:"checkinDurationDays" gorm:"not null;default:0"`
	CheckinCreditExpiryDays  int   `json:"checkinCreditExpiryDays" gorm:"not null;default:0"`
}
