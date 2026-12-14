package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"infinite-canvas/backend/internal/auth"
	"infinite-canvas/backend/internal/database"
	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/repository"
	"infinite-canvas/backend/internal/service"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func TestPaymentOrdersHTTPScopesAndPaginates(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	for _, record := range []any{
		&model.User{ID: "member", Username: "member", Email: "member@example.invalid", Role: model.UserRoleUser, Status: model.UserStatusActive},
		&model.AuthSession{ID: "session", UserID: "member", TokenHash: auth.HashToken("token"), ExpiresAt: time.Now().Add(time.Hour)},
	} {
		if err := db.Create(record).Error; err != nil {
			t.Fatal(err)
		}
	}
	for i, owner := range []string{"member", "member", "other"} {
		id := fmt.Sprintf("order-%d", i)
		order := model.PaymentOrder{ID: id, UserID: owner, IdempotencyKey: id, MerchantOrderNo: id, Status: model.PaymentOrderPending, CreatedAt: time.Unix(int64(i), 0), ExpiresAt: time.Now().Add(time.Hour), CheckoutMode: "qr_code", CheckoutValue: "checkout-" + id}
		if err := db.Create(&order).Error; err != nil {
			t.Fatal(err)
		}
	}
	router := gin.New()
	repo := repository.New(db)
	RegisterPaymentRoutes(router.Group("/api"), service.New(repo, t.TempDir()))
	request := func(method, path string, authenticated bool) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, nil)
		if authenticated {
			req.AddCookie(&http.Cookie{Name: service.SessionCookieName, Value: "session.token"})
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	call := func(path string, authenticated bool) *httptest.ResponseRecorder {
		return request(http.MethodGet, path, authenticated)
	}
	if w := call("/api/payments/orders", false); w.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous: %d %s", w.Code, w.Body.String())
	}
	if w := call("/api/payments/orders?page=invalid", true); w.Code != http.StatusBadRequest {
		t.Fatalf("pagination: %d %s", w.Code, w.Body.String())
	}
	for page, wantID := range []string{"order-1", "order-0", ""} {
		w := call(fmt.Sprintf("/api/payments/orders?page=%d&pageSize=1&userId=other", page+1), true)
		var response struct {
			Code int
			Data struct {
				Orders   []service.PaymentOrderView
				Total    int
				Page     int
				PageSize int
			}
		}
		if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || w.Code != http.StatusOK || response.Code != 0 || response.Data.Total != 2 || response.Data.Page != page+1 || response.Data.PageSize != 1 {
			t.Fatalf("list: %d %s err=%v", w.Code, w.Body.String(), err)
		}
		if wantID == "" {
			if response.Data.Orders == nil || len(response.Data.Orders) != 0 {
				t.Fatalf("empty page: %+v", response.Data)
			}
		} else if len(response.Data.Orders) != 1 || response.Data.Orders[0].ID != wantID || response.Data.Orders[0].Checkout.Value != "checkout-"+wantID {
			t.Fatalf("own recoverable order: %+v", response.Data)
		}
	}
	if w := call("/api/payments/orders/order-2", true); w.Code != http.StatusNotFound {
		t.Fatalf("foreign checkout: %d %s", w.Code, w.Body.String())
	}

	t.Run("delete closed order from personal lists", func(t *testing.T) {
		for _, order := range []model.PaymentOrder{
			{ID: "closed-own", UserID: "member", IdempotencyKey: "closed-own", MerchantOrderNo: "closed-own", ProviderID: "test", Currency: "CNY", AmountFen: 100, CreditsMicrocredits: 1_000_000, Status: model.PaymentOrderClosed},
			{ID: "closed-foreign", UserID: "other", IdempotencyKey: "closed-foreign", MerchantOrderNo: "closed-foreign", Status: model.PaymentOrderClosed},
		} {
			if err := db.Create(&order).Error; err != nil {
				t.Fatal(err)
			}
		}
		assertList := func(filter string, total int, ids ...string) {
			t.Helper()
			w := call("/api/payments/orders?status="+filter, true)
			var response struct {
				Code int
				Data service.PaymentOrderPage
			}
			if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || w.Code != http.StatusOK || response.Code != 0 || response.Data.Total != int64(total) || len(response.Data.Orders) != len(ids) {
				t.Fatalf("list %s: %d %s err=%v", filter, w.Code, w.Body.String(), err)
			}
			for i, id := range ids {
				if response.Data.Orders[i].ID != id {
					t.Fatalf("list %s: order %d = %q, want %q", filter, i, response.Data.Orders[i].ID, id)
				}
			}
		}
		assertList("closed", 1, "closed-own")
		for _, check := range []struct {
			id            string
			authenticated bool
			status        int
		}{
			{"closed-own", false, http.StatusUnauthorized},
			{"closed-foreign", true, http.StatusNotFound},
			{"missing", true, http.StatusNotFound},
			{"order-0", true, http.StatusConflict},
			{"closed-own", true, http.StatusOK},
			{"closed-own", true, http.StatusOK},
		} {
			w := request(http.MethodDelete, "/api/payments/orders/"+check.id, check.authenticated)
			if w.Code != check.status {
				t.Fatalf("delete %s: %d %s, want %d", check.id, w.Code, w.Body.String(), check.status)
			}
		}
		assertList("all", 2, "order-1", "order-0")
		assertList("closed", 0)
		saved, err := repo.PaymentOrderByMerchant("test", "closed-own")
		if err != nil || saved.Status != model.PaymentOrderClosed || saved.UserHiddenAt == nil {
			t.Fatalf("stored payment order after user removal: %+v %v", saved, err)
		}
		adminOrders, total, err := repo.AdminPaymentOrders(repository.PaymentOrderFilter{Status: string(model.PaymentOrderClosed)}, 10, 0)
		if err != nil || total != 2 || len(adminOrders) != 2 {
			t.Fatalf("admin closed orders: %+v total=%d err=%v", adminOrders, total, err)
		}
		evidence := repository.PaymentEvidence{ProviderTradeNo: "late-trade", AmountFen: 100, Currency: "CNY"}
		credited, granted, err := repo.CompletePaymentOrder("test", "closed-own", evidence)
		if err != nil || !granted || credited.Status != model.PaymentOrderCredited || credited.UserHiddenAt != nil {
			t.Fatalf("late payment: order=%+v granted=%t err=%v", credited, granted, err)
		}
		if w := request(http.MethodDelete, "/api/payments/orders/closed-own", true); w.Code != http.StatusConflict {
			t.Fatalf("delete credited order: %d %s", w.Code, w.Body.String())
		}
		assertList("completed", 1, "closed-own")
		assertList("all", 3, "closed-own", "order-1", "order-0")
	})
}
