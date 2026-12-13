package app

import (
	"infinite-canvas/backend/internal/model"
	"testing"
)

func TestDeleteTopupProductRequiresPermission(t *testing.T) {
	s, _, _, _ := creationTestService(t)
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin}
	product, err := s.CreateTopupProduct(admin, TopupProductRequest{Name: "积分包", AmountFen: 100, CreditsMicrocredits: CreditScale, Enabled: true})
	if err != nil {
		t.Fatal(err)
	}
	for _, actor := range []*model.User{nil, {ID: "user", Role: model.UserRoleUser}} {
		if err := s.DeleteTopupProduct(actor, product.ID); err == nil {
			t.Fatal("unauthorized deletion succeeded")
		}
	}
	if err := s.DeleteTopupProduct(admin, product.ID); err != nil {
		t.Fatal(err)
	}
	p, err := s.repo.TopupProduct(product.ID)
	if err != nil || p.DeletedAt == nil {
		t.Fatalf("product=%+v err=%v", p, err)
	}
}
