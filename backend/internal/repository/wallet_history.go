package repository

import (
	"time"

	"infinite-canvas/backend/internal/model"
)

// WalletHistoryEntry is a read projection: one billing order or one standalone credit entry.
type WalletHistoryEntry struct {
	ID                             string              `json:"id"`
	Type                           string              `json:"type"`
	AmountMicrocredits             int64               `json:"amountMicrocredits"`
	Model                          string              `json:"model,omitempty"`
	Scene                          string              `json:"scene,omitempty"`
	Note                           string              `json:"note,omitempty"`
	CreatedAt                      time.Time           `json:"createdAt"`
	BillingOrderID                 string              `json:"billingOrderId,omitempty"`
	PaymentOrderID                 string              `json:"paymentOrderId,omitempty"`
	RedeemCodeID                   string              `json:"redeemCodeId,omitempty"`
	RedeemBatchID                  string              `json:"redeemBatchId,omitempty"`
	BillingStatus                  model.BillingStatus `json:"billingStatus,omitempty"`
	ReservedMicrocredits           int64               `json:"reservedMicrocredits"`
	ChargedMicrocredits            int64               `json:"chargedMicrocredits"`
	RefundedMicrocredits           int64               `json:"refundedMicrocredits"`
	PaymentProviderID              string              `json:"paymentProviderId,omitempty"`
	PaymentProviderName            string              `json:"paymentProviderName,omitempty" gorm:"-"`
	BalanceAfterMicrocredits       *int64              `json:"balanceAfterMicrocredits"`
	LegacyBalanceAfterMicrocredits *int64              `json:"-"`
}

func (r *Repository) WalletHistory(userID string, entryType string, limit int, offset int) ([]WalletHistoryEntry, int64, error) {
	accountID := model.PersonalCreditAccountID(userID)
	ledger := r.db.Model(&model.CreditLedgerEntry{}).
		Select(`credit_ledger_entries.id, credit_ledger_entries.type, amount_microcredits, model, scene, note, credit_ledger_entries.created_at,
			credit_ledger_entries.created_at AS settled_at, credit_ledger_entries.created_at AS refunded_at, credit_ledger_entries.created_at AS terminal_entry_at,
			'' AS billing_order_id, credit_ledger_entries.payment_order_id, credit_ledger_entries.redeem_code_id, credit_ledger_entries.redeem_batch_id,
			'' AS billing_status, 0 AS reserved_microcredits,
			0 AS charged_microcredits, 0 AS refunded_microcredits, COALESCE(payment_orders.provider_id, '') AS payment_provider_id,
			credit_ledger_entries.settled_balance_after_microcredits AS balance_after_microcredits,
			credit_ledger_entries.available_after_microcredits + credit_ledger_entries.reserved_after_microcredits AS legacy_balance_after_microcredits`).
		Joins("LEFT JOIN payment_orders ON payment_orders.id = credit_ledger_entries.payment_order_id AND payment_orders.user_id = credit_ledger_entries.user_id").
		Where("credit_ledger_entries.account_id = ? AND billing_order_id = ? AND type <> ?", accountID, "", model.CreditLedgerReserve)
	orders := r.db.Model(&model.BillingOrder{}).
		Select(`billing_orders.id, 'billing' AS type, 0 AS amount_microcredits, billing_orders.model, billing_orders.scene,
			CASE WHEN status = 'settled' THEN COALESCE(terminal.note, '') ELSE error END AS note,
			billing_orders.created_at, billing_orders.settled_at, billing_orders.refunded_at, terminal.created_at AS terminal_entry_at,
			billing_orders.id AS billing_order_id, '' AS payment_order_id, '' AS redeem_code_id, '' AS redeem_batch_id, status AS billing_status,
			reserved_amount_microcredits AS reserved_microcredits,
			actual_amount_microcredits AS charged_microcredits,
			refunded_amount_microcredits AS refunded_microcredits, '' AS payment_provider_id,
			terminal.settled_balance_after_microcredits AS balance_after_microcredits,
			terminal.available_after_microcredits + terminal.reserved_after_microcredits AS legacy_balance_after_microcredits`).
		Joins(`LEFT JOIN credit_ledger_entries AS terminal ON terminal.id = (
			SELECT entry.id FROM credit_ledger_entries AS entry
			WHERE entry.billing_order_id = billing_orders.id AND entry.account_id = billing_orders.billing_account_id
				AND entry.user_id = billing_orders.user_id
				AND ((billing_orders.status = 'settled' AND entry.type = 'consume')
					OR (billing_orders.status = 'refunded' AND entry.type = 'refund' AND entry.created_at >= billing_orders.refunded_at))
			ORDER BY entry.created_at DESC, entry.id DESC LIMIT 1
		)`).
		Where("billing_account_id = ?", accountID)
	switch entryType {
	case "increase":
		ledger = ledger.Where("type IN ?", []model.CreditLedgerType{model.CreditLedgerRedeem, model.CreditLedgerPaymentTopup, model.CreditLedgerRefund, model.CreditLedgerSignupBonus, model.CreditLedgerCheckinBonus, model.CreditLedgerReferral})
		orders = orders.Where("status = ?", model.BillingStatusRefunded)
	case "admin":
		ledger = ledger.Where("type IN ?", []model.CreditLedgerType{model.CreditLedgerAdminGrant, model.CreditLedgerAdminAdjust})
		orders = orders.Where("1 = 0")
	case "income":
		ledger = ledger.Where("(type IN ? OR (type = ? AND amount_microcredits > 0))", []model.CreditLedgerType{
			model.CreditLedgerRedeem, model.CreditLedgerPaymentTopup, model.CreditLedgerMembershipBonus, model.CreditLedgerAdminGrant,
			model.CreditLedgerAdminAdjust, model.CreditLedgerSignupBonus, model.CreditLedgerCheckinBonus, model.CreditLedgerReferral,
		}, model.CreditLedgerTeamTransfer)
		orders = orders.Where("1 = 0")
	case "expenses":
		ledger = ledger.Where("(type IN ? OR (type = ? AND amount_microcredits < 0))", []model.CreditLedgerType{model.CreditLedgerConsume, model.CreditLedgerRefund, checkinExpirationType}, model.CreditLedgerTeamTransfer)
	case "consume":
		ledger = ledger.Where("type = ?", model.CreditLedgerConsume)
		orders = orders.Where("status = ?", model.BillingStatusSettled)
	case "refund":
		ledger = ledger.Where("type = ?", model.CreditLedgerRefund)
		orders = orders.Where("status = ?", model.BillingStatusRefunded)
	}
	// Paginate the order projection, not raw ledger rows: a release must never land on another page.
	query := r.db.Table("(? UNION ALL ?) AS wallet_history", ledger, orders)
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	// Keep scanned timestamps as direct columns so SQLite decodes them as times.
	var rows []struct {
		WalletHistoryEntry `gorm:"embedded"`
		SettledAt          *time.Time
		RefundedAt         *time.Time
		TerminalEntryAt    *time.Time
	}
	if err := query.Order(`CASE billing_status
		WHEN 'settled' THEN COALESCE(settled_at, terminal_entry_at, created_at)
		WHEN 'refunded' THEN COALESCE(refunded_at, created_at)
		ELSE created_at END DESC, id DESC`).Limit(limit).Offset(offset).Find(&rows).Error; err != nil {
		return nil, 0, err
	}
	items := make([]WalletHistoryEntry, 0, len(rows))
	for _, row := range rows {
		entry := row.WalletHistoryEntry
		if entry.BillingStatus == model.BillingStatusSettled {
			if row.SettledAt != nil {
				entry.CreatedAt = *row.SettledAt
			} else if row.TerminalEntryAt != nil {
				entry.CreatedAt = *row.TerminalEntryAt
			}
		} else if entry.BillingStatus == model.BillingStatusRefunded && row.RefundedAt != nil {
			entry.CreatedAt = *row.RefundedAt
		}
		items = append(items, entry)
	}
	if err := r.fillLegacyWalletBalances(accountID, items); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func (r *Repository) fillLegacyWalletBalances(accountID string, items []WalletHistoryEntry) error {
	var firstRestricted time.Time
	loaded := false
	for index := range items {
		entry := &items[index]
		if entry.BalanceAfterMicrocredits != nil || entry.LegacyBalanceAfterMicrocredits == nil {
			continue
		}
		if !loaded {
			var restricted []model.CreditLedgerEntry
			// Older ledger rows record the general pool. A restricted redemption puts its amount in a different pool.
			if err := r.db.Select("created_at").Where("account_id = ? AND type = ? AND amount_microcredits > 0 AND COALESCE(available_delta_microcredits, 0) <> amount_microcredits", accountID, model.CreditLedgerRedeem).
				Order("created_at ASC").Limit(1).Find(&restricted).Error; err != nil {
				return err
			}
			if len(restricted) > 0 {
				firstRestricted = restricted[0].CreatedAt
			}
			loaded = true
		}
		if firstRestricted.IsZero() || entry.CreatedAt.Before(firstRestricted) {
			entry.BalanceAfterMicrocredits = entry.LegacyBalanceAfterMicrocredits
		}
	}
	return nil
}
