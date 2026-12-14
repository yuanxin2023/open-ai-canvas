package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/payment"
	"infinite-canvas/backend/internal/protocol"
	paymentplugins "infinite-canvas/backend/payment-plugins"
)

func TestAdminCloseEpayOrderAfterPluginUpgrade(t *testing.T) {
	for _, tc := range []struct {
		name    string
		status  model.PaymentOrderStatus
		queries int32
	}{
		{"unpaid", model.PaymentOrderClosed, 2},
		{"paid_during_close", model.PaymentOrderCredited, 2},
		{"unknown", model.PaymentOrderPending, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			testEpayCloseAfterUpgrade(t, tc.status, tc.queries)
		})
	}
}

func TestPaymentRuntimeChecksOrderBindings(t *testing.T) {
	s, manifest := newPaymentLifecycleService(t, model.PaymentOrderPending, func(order *model.PaymentOrder) {
		order.ProviderConfigID = "config"
		order.ProviderConfigVersion = 1
	})
	desc := payment.DescriptorFromManifest(manifest, manifest.Contributes.PaymentProviders[0])
	provider := &paymentPauseRuntime{descriptor: desc}
	var err error
	s.paymentRegistry, err = payment.NewRegistry(provider)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.repo.CreatePaymentProviderConfig(&model.PaymentProviderConfig{
		ID: "config", ProviderID: desc.ID, PluginID: desc.PluginID, PluginVersion: desc.PluginVersion, ConfigCipher: "{}",
	}); err != nil {
		t.Fatal(err)
	}
	order, err := s.repo.PaymentOrder("active-order")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name   string
		change func(*model.PaymentOrder)
		status int
	}{
		{"missing plugin", func(o *model.PaymentOrder) { o.ProviderID = "missing" }, http.StatusServiceUnavailable},
		{"wrong plugin", func(o *model.PaymentOrder) { o.PluginID = "other" }, http.StatusConflict},
		{"wrong runtime", func(o *model.PaymentOrder) { o.PluginVersion = "2.0.0" }, http.StatusConflict},
		{"missing config", func(o *model.PaymentOrder) { o.ProviderConfigID = "missing" }, http.StatusConflict},
		{"wrong config version", func(o *model.PaymentOrder) { o.ProviderConfigVersion++ }, http.StatusConflict},
	} {
		t.Run(tc.name, func(t *testing.T) {
			changed := *order
			tc.change(&changed)
			err := s.closePaymentOrder(t.Context(), &changed)
			if appErr, ok := err.(*AppError); !ok || appErr.Status != tc.status || provider.queries != 0 {
				t.Fatalf("error=%v queries=%d", err, provider.queries)
			}
		})
	}
	order.Status = model.PaymentOrderClosed
	provider.descriptor.PluginVersion = "2.0.0"
	if err := s.queryPaymentOrder(t.Context(), order); err != nil || provider.queries != 1 {
		t.Fatalf("late payment check after upgrade: %v queries=%d", err, provider.queries)
	}
}

func testEpayCloseAfterUpgrade(t *testing.T, want model.PaymentOrderStatus, wantQueries int32) {
	s, db, _, _ := creationTestService(t)
	var queries atomic.Int32
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/mapi.php" && r.PostFormValue("type") == "wxpay" {
			_ = json.NewEncoder(w).Encode(map[string]any{"code": 1, "qrcode": "https://example.invalid/qr"})
			return
		}
		q := r.URL.Query()
		if r.URL.Path != "/api.php" || q.Get("out_trade_no") == "" || q.Get("key") != "original" {
			http.Error(w, "unexpected query", http.StatusBadRequest)
			return
		}
		n := queries.Add(1)
		if want == model.PaymentOrderPending {
			http.Error(w, "unavailable", http.StatusBadGateway)
			return
		}
		status := 0
		if want == model.PaymentOrderCredited && n == 2 {
			status = 1
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"code": 1, "status": status, "trade_no": "trade", "out_trade_no": q.Get("out_trade_no"), "money": "1.00"})
	}))
	defer gateway.Close()
	provider := paymentplugins.NewEpayProvider(gateway.Client())
	desc := provider.Descriptor()
	var err error
	s.paymentRegistry, err = payment.NewRegistry(provider)
	if err != nil {
		t.Fatal(err)
	}
	s.pluginRuntime = &pluginRuntime{plugins: map[string]pluginRecord{
		desc.PluginID: {Metadata: protocol.Metadata{ID: desc.PluginID, Version: desc.PluginVersion}, Status: "enabled", Source: PluginOriginOfficial},
	}}
	if err := db.Create(&model.PluginPlatformState{PluginID: desc.PluginID, Available: true}).Error; err != nil {
		t.Fatal(err)
	}
	saveConfig := func(version, key string) {
		t.Helper()
		raw, err := json.Marshal(payment.Config{"pid": "local", "key": key, "gateway": gateway.URL, "publicBaseUrl": "https://example.invalid", "checkoutMode": "qr_code", "payType": "wxpay"})
		if err != nil {
			t.Fatal(err)
		}
		cipher, err := s.encryptSettingSecret(string(raw))
		if err != nil {
			t.Fatal(err)
		}
		if err := s.repo.CreatePaymentProviderConfig(&model.PaymentProviderConfig{
			ID: newID(), ProviderID: desc.ID, PluginID: desc.PluginID, PluginVersion: version,
			ConfigCipher: cipher, Enabled: true, CloseAfterMinutes: 30,
		}); err != nil {
			t.Fatal(err)
		}
	}
	saveConfig("1.0.0", "original")
	product := &model.TopupProduct{ID: "product", Name: "credits", Enabled: true, AmountFen: 100, Currency: "CNY", CreditsMicrocredits: CreditScale}
	if err := s.repo.CreateTopupProduct(product); err != nil {
		t.Fatal(err)
	}
	order, err := s.CreatePaymentOrder(t.Context(), &model.User{ID: "user"}, CreatePaymentOrderRequest{
		ProductID: product.ID, ProviderID: desc.ID, IdempotencyKey: newID(),
	})
	if err != nil {
		t.Fatal(err)
	}
	saveConfig(desc.PluginVersion, "rotated")
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin}
	result, err := s.AdminClosePaymentOrder(t.Context(), admin, order.ID)
	if want == model.PaymentOrderPending {
		if appErr, ok := err.(*AppError); !ok || appErr.Status != http.StatusBadGateway {
			t.Fatalf("unexpected query error: %v", err)
		}
	} else if err != nil || result.Status != want {
		t.Fatalf("close after upgrade: order=%+v error=%T %v", result, err, err)
	}
	saved, err := s.repo.PaymentOrder(order.ID)
	if err != nil || saved.Status != want || queries.Load() != wantQueries {
		t.Fatalf("saved=%+v error=%v queries=%d", saved, err, queries.Load())
	}
}
