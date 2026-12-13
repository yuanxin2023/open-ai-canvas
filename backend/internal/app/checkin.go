package app

import "infinite-canvas/backend/internal/model"

func validateCheckinTerms(terms model.CheckinTerms) error {
	if terms.CheckinCreditExpiryDays < 0 || terms.CheckinCreditExpiryDays > 3650 || (terms.DailyCheckinMicrocredits == 0 && terms.CheckinCreditExpiryDays != 0) {
		return BadAuthRequest("签到积分有效期须为 0 至 3650 天，0 表示永久有效；关闭签到时设为 0")
	}
	if terms.DailyCheckinMicrocredits < 0 || terms.DailyCheckinMicrocredits > 100_000*CreditScale || !validCreditPrecision(terms.DailyCheckinMicrocredits) {
		return BadAuthRequest("每日签到积分必须为 0 至 100,000，最多保留 2 位小数")
	}
	if terms.CheckinDurationDays < 0 || terms.CheckinDurationDays > 3650 || (terms.DailyCheckinMicrocredits > 0 && terms.CheckinDurationDays == 0) || (terms.DailyCheckinMicrocredits == 0 && terms.CheckinDurationDays != 0) {
		return BadAuthRequest("开启签到权益须设置 1 至 3650 天有效期，关闭时积分和天数均设为 0")
	}
	return nil
}
