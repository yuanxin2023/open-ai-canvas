package repository

import (
	"errors"
	"testing"
	"time"

	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
)

func TestDeleteTopupProductPreservesOrderInventory(t *testing.T) {
	db := openPaymentTestDB(t)
	repo := New(db)
	product := model.TopupProduct{ID: "stock", Name: "限量", AmountFen: 100, CreditsMicrocredits: 100_000_000, Enabled: true, SaleStrategy: model.TopupSaleStrategyInventory, StockTotal: 5, StockRemaining: 5}
	if err := repo.CreateTopupProduct(&product); err != nil {
		t.Fatal(err)
	}
	order := paymentLimitTestOrder("before-delete", product.ID)
	if _, _, err := repo.CreatePaymentOrderWithProductReservation(order); err != nil {
		t.Fatal(err)
	}
	if err := repo.DeleteTopupProduct(product.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	if err := repo.DeleteTopupProduct(product.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	for _, includeDisabled := range []bool{false, true} {
		products, err := repo.TopupProducts(includeDisabled)
		if err != nil || len(products) != 0 {
			t.Fatalf("products=%v err=%v", products, err)
		}
	}
	if _, _, err := repo.CreatePaymentOrderWithProductReservation(paymentLimitTestOrder("after-delete", product.ID)); !errors.Is(err, ErrTopupUnavailable) {
		t.Fatalf("new purchase: %v", err)
	}
	if err := repo.UpdateTopupProduct(product.ID, func(p *model.TopupProduct) (*model.TopupProduct, error) { p.Enabled = true; return p, nil }); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatalf("update: %v", err)
	}
	if err := repo.MarkPaymentOrderClosed(order.ID, "CLOSED", true); err != nil {
		t.Fatal(err)
	}
	p, err := repo.TopupProduct(product.ID)
	if err != nil || p.DeletedAt == nil || p.Enabled || p.StockRemaining != 5 {
		t.Fatalf("retained product=%+v err=%v", p, err)
	}
	var auditCount int64
	db.Model(&model.AdminAuditEvent{}).Where("action = ? AND actor_user_id = ?", "topup_product.delete", "admin").Count(&auditCount)
	if auditCount != 1 {
		t.Fatalf("audit count=%d", auditCount)
	}
	completed, granted, err := repo.CompletePaymentOrder(order.ProviderID, order.MerchantOrderNo, PaymentEvidence{
		ProviderTradeNo: "late-trade", ProviderStatus: "SUCCESS", AmountFen: order.AmountFen, Currency: order.Currency, PaidAt: time.Now(),
	})
	if err != nil || !granted || completed.Status != model.PaymentOrderCredited {
		t.Fatalf("late payment: order=%+v granted=%v err=%v", completed, granted, err)
	}
	p, err = repo.TopupProduct(product.ID)
	if err != nil || p.StockRemaining != 4 || p.DeletedAt == nil || p.Enabled {
		t.Fatalf("late payment inventory: %+v err=%v", p, err)
	}
}

func TestDeleteTopupProductRollsBackWithoutAudit(t *testing.T) {
	db := openPaymentTestDB(t)
	repo := New(db)
	product := model.TopupProduct{ID: "product", Enabled: true}
	if err := repo.CreateTopupProduct(&product); err != nil {
		t.Fatal(err)
	}
	if err := db.Migrator().DropTable(&model.AdminAuditEvent{}); err != nil {
		t.Fatal(err)
	}
	if err := repo.DeleteTopupProduct(product.ID, "admin"); err == nil {
		t.Fatal("expected audit failure")
	}
	p, err := repo.TopupProduct(product.ID)
	if err != nil || p.DeletedAt != nil || !p.Enabled {
		t.Fatalf("deletion not rolled back: %+v %v", p, err)
	}
}
