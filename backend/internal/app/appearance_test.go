package app

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"infinite-canvas/backend/internal/database"
	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/repository"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func TestAppearanceDefaultsUseBuiltInNeutralIdentity(t *testing.T) {
	svc, _, _, _ := newAppearanceTestService(t)

	appearance, err := svc.Appearance()
	if err != nil {
		t.Fatal(err)
	}
	if appearance.Configured || appearance.SchemaVersion != appearanceSchemaVersion || appearance.BrandName != defaultAppearanceBrandName || appearance.BrandSlug != defaultAppearanceBrandSlug || appearance.AuthHeroTitle != defaultAppearanceHeroTitle || appearance.AuthHeroDescription != "" || appearance.LogoURL != defaultAppearanceLogoURL || appearance.DarkLogoURL != defaultAppearanceLogoURL || !appearance.LogoFrameEnabled || appearance.AuthVideoURL != defaultAppearanceVideoURL || appearance.AuthVideoPosterURL != defaultAppearancePosterURL || !appearance.AuthVideoAutoplay || appearance.ComposerGlowColor != defaultComposerGlowColor || !appearance.ComposerGlowEnabled || appearance.ComposerGlowIntensity != defaultComposerGlowIntensity || appearance.ComposerGlowSize != defaultComposerGlowSize || appearance.ComposerGlowPositionX != defaultComposerGlowX || appearance.ComposerGlowPositionY != defaultComposerGlowY || appearance.SEOTitle != defaultAppearanceBrandName || !strings.Contains(appearance.SEODescription, defaultAppearanceBrandName) || !strings.Contains(appearance.FooterCopyright, defaultAppearanceBrandName) || appearance.ICPFilingEnabled {
		t.Fatalf("Appearance() = %#v", appearance)
	}
	if appearance.LogoConfigured || appearance.DarkLogoConfigured || appearance.AuthVideoConfigured || appearance.AuthVideoPosterConfigured || appearance.Revision != "builtin" {
		t.Fatalf("Appearance() configured state = %#v", appearance)
	}
}

func TestAppearanceContractsIgnoreLegacySkinFields(t *testing.T) {
	value := defaultAppearanceSetting()
	legacy := []byte(`{"schemaVersion":7,"brandName":"旧品牌","skinId":"custom-old","skinThemes":[{"id":"custom-old"}],"activeSkin":{"id":"custom-old"}}`)
	if err := json.Unmarshal(legacy, &value); err != nil {
		t.Fatal(err)
	}
	value.SchemaVersion = appearanceSchemaVersion

	adminJSON, err := json.Marshal(AdminAppearanceSetting{AppearanceSetting: value})
	if err != nil {
		t.Fatal(err)
	}
	publicJSON, err := json.Marshal(publicAppearanceSetting(nil, value))
	if err != nil {
		t.Fatal(err)
	}
	for _, encoded := range [][]byte{adminJSON, publicJSON} {
		if strings.Contains(string(encoded), "skinId") || strings.Contains(string(encoded), "skinThemes") || strings.Contains(string(encoded), "activeSkin") {
			t.Fatalf("appearance response still exposes removed skin fields: %s", encoded)
		}
		if !strings.Contains(string(encoded), `"schemaVersion":14`) {
			t.Fatalf("appearance response schema version = %s", encoded)
		}
	}
}

func TestAppearanceComposerGlowValidation(t *testing.T) {
	value := defaultAppearanceSetting()
	value.ComposerGlowColor = "#C7C4FF"
	value.ComposerGlowEnabled = true
	value.ComposerGlowIntensity = 65
	value.ComposerGlowSize = 150
	value.ComposerGlowPositionX = 72
	value.ComposerGlowPositionY = -32
	if err := validateAppearanceSetting(value); err != nil {
		t.Fatalf("validateAppearanceSetting(valid glow) = %v", err)
	}
	value.ComposerGlowColor = "red; background: url(javascript:alert(1))"
	if err := validateAppearanceSetting(value); err == nil {
		t.Fatal("validateAppearanceSetting(invalid color) unexpectedly succeeded")
	}
	value = defaultAppearanceSetting()
	for _, mutate := range []func(*AppearanceSetting){
		func(setting *AppearanceSetting) { setting.ComposerGlowIntensity = 101 },
		func(setting *AppearanceSetting) { setting.ComposerGlowSize = 181 },
		func(setting *AppearanceSetting) { setting.ComposerGlowPositionX = 9 },
		func(setting *AppearanceSetting) { setting.ComposerGlowPositionY = 101 },
	} {
		candidate := value
		mutate(&candidate)
		if err := validateAppearanceSetting(candidate); err == nil {
			t.Fatalf("validateAppearanceSetting(invalid geometry) unexpectedly succeeded: %#v", candidate)
		}
	}
}

func TestAppearanceBackfillsVersionEightFieldsAndIgnoresLegacySkin(t *testing.T) {
	svc, db, _, admin := newAppearanceTestService(t)
	legacy := model.SystemSetting{Key: appearanceSettingKey, ValueJSON: `{"schemaVersion":7,"brandName":"旧品牌","skinId":"custom-old","skinThemes":[{"id":"custom-old"}]}`}
	if err := db.Create(&legacy).Error; err != nil {
		t.Fatal(err)
	}

	appearance, err := svc.Appearance()
	if err != nil {
		t.Fatal(err)
	}
	if appearance.SchemaVersion != appearanceSchemaVersion || appearance.BrandName != "旧品牌" || appearance.BrandSlug != defaultAppearanceBrandSlug || appearance.AuthHeroTitle != defaultAppearanceHeroTitle || appearance.AuthHeroDescription != "" || appearance.DarkLogoURL != defaultAppearanceLogoURL || !appearance.LogoFrameEnabled || !appearance.AuthVideoAutoplay || appearance.SEOTitle != "旧品牌" || !strings.Contains(appearance.SEODescription, "旧品牌") || !strings.Contains(appearance.FooterCopyright, "旧品牌") {
		t.Fatalf("legacy appearance = %#v", appearance)
	}
	if _, err := svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "旧品牌", BrandSlug: defaultAppearanceBrandSlug, AuthHeroTitle: defaultAppearanceHeroTitle, LogoFrameEnabled: true, AuthVideoAutoplay: true}); err != nil {
		t.Fatal(err)
	}
	var saved model.SystemSetting
	if err := db.Where("key = ?", appearanceSettingKey).First(&saved).Error; err != nil {
		t.Fatal(err)
	}
	if strings.Contains(saved.ValueJSON, "skinId") || strings.Contains(saved.ValueJSON, "skinThemes") || !strings.Contains(saved.ValueJSON, `"schemaVersion":14`) {
		t.Fatalf("saved appearance retained removed skin fields: %s", saved.ValueJSON)
	}
}

func TestAppearanceMigratesEarlierBuiltInIdentity(t *testing.T) {
	svc, db, _, _ := newAppearanceTestService(t)
	earlierName := string([]rune{24433, 31574})
	legacy := defaultAppearanceSetting()
	legacy.SchemaVersion = legacyAppearanceIdentitySchemaVersion - 1
	legacy.BrandName = earlierName
	legacy.Canvas.AgentName = earlierName
	legacy.SEOTitle = earlierName
	legacy.FooterCopyright = "© 2026 " + earlierName + ". All rights reserved."
	encoded, err := json.Marshal(legacy)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.SystemSetting{Key: appearanceSettingKey, ValueJSON: string(encoded)}).Error; err != nil {
		t.Fatal(err)
	}

	appearance, err := svc.Appearance()
	if err != nil {
		t.Fatal(err)
	}
	if appearance.SchemaVersion != appearanceSchemaVersion || appearance.BrandName != defaultAppearanceBrandName || appearance.Canvas.AgentName != defaultCanvasAppearance().AgentName || appearance.SEOTitle != defaultAppearanceBrandName || strings.Contains(appearance.FooterCopyright, earlierName) {
		t.Fatalf("migrated appearance = %#v", appearance)
	}
	var saved model.SystemSetting
	if err := db.Where("key = ?", appearanceSettingKey).First(&saved).Error; err != nil {
		t.Fatal(err)
	}
	if strings.Contains(saved.ValueJSON, earlierName) || !strings.Contains(saved.ValueJSON, `"schemaVersion":14`) {
		t.Fatalf("persisted appearance was not migrated: %s", saved.ValueJSON)
	}
}

func TestUpdateAppearancePersistsAuditsAndUsesVersionedPublicAssets(t *testing.T) {
	svc, db, dataDir, admin := newAppearanceTestService(t)
	resources := []model.Resource{
		{ID: "brand-logo", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/logo.png", MimeType: "image/png"},
		{ID: "brand-logo-dark", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/logo-dark.png", MimeType: "image/png"},
		{ID: "brand-video", UserID: admin.ID, Kind: "video", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/video.mp4", MimeType: "video/mp4"},
		{ID: "brand-poster", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/poster.jpg", MimeType: "image/jpeg"},
	}
	if err := db.Create(&resources).Error; err != nil {
		t.Fatal(err)
	}
	writeAppearanceResourceFixtures(t, dataDir, resources)

	updated, err := svc.UpdateAppearance(admin, AppearanceSetting{
		BrandName:                 "HIMA Studio",
		BrandSlug:                 "hima-studio",
		AuthHeroTitle:             "把灵感，\n变成可见的故事。",
		AuthHeroDescription:       "从画布开始，持续推进你的创作。",
		LogoResourceID:            "brand-logo",
		DarkLogoResourceID:        "brand-logo-dark",
		LogoFrameEnabled:          false,
		AuthVideoResourceID:       "brand-video",
		AuthVideoPosterResourceID: "brand-poster",
		AuthVideoAutoplay:         false,
		SEOTitle:                  "HIMA Studio - AI 影视工作台",
		SEODescription:            "面向 Agent、图片、视频、画布与短剧生产的一体化 AI 创作工作台。",
		SEOKeywords:               "AI 影视,短剧,画布",
		FooterCopyright:           "© 2026 HIMA Studio. All rights reserved.",
		ICPFilingEnabled:          true,
		ICPFilingNumber:           "蜀ICP备2026000000号-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	if !updated.Configured || updated.BrandName != "HIMA Studio" || updated.BrandSlug != "hima-studio" || updated.Public.BrandSlug != "hima-studio" || updated.AuthHeroTitle != "把灵感，\n变成可见的故事。" || updated.Public.AuthHeroDescription != "从画布开始，持续推进你的创作。" || !updated.Public.LogoConfigured || !updated.Public.DarkLogoConfigured || updated.Public.LogoFrameEnabled || !updated.Public.AuthVideoConfigured || !updated.Public.AuthVideoPosterConfigured || updated.Public.AuthVideoAutoplay || updated.Public.SEOTitle != "HIMA Studio - AI 影视工作台" || updated.Public.SEOKeywords != "AI 影视,短剧,画布" || !updated.Public.ICPFilingEnabled || updated.Public.ICPFilingNumber != "蜀ICP备2026000000号-1" {
		t.Fatalf("UpdateAppearance() = %#v", updated)
	}
	for _, assetURL := range []string{updated.Public.LogoURL, updated.Public.DarkLogoURL, updated.Public.AuthVideoURL, updated.Public.AuthVideoPosterURL} {
		if !strings.HasPrefix(assetURL, "/api/public/appearance/assets/") || !strings.Contains(assetURL, "?v=") {
			t.Fatalf("versioned asset URL = %q", assetURL)
		}
	}
	encodedPublic, err := json.Marshal(updated.Public)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(encodedPublic), "brand-logo") || strings.Contains(string(encodedPublic), "brand-logo-dark") || strings.Contains(string(encodedPublic), "brand-video") || strings.Contains(string(encodedPublic), "brand-poster") {
		t.Fatalf("public appearance leaked resource IDs: %s", encodedPublic)
	}
	if strings.Contains(string(encodedPublic), "skinId") || strings.Contains(string(encodedPublic), "activeSkin") || strings.Contains(string(encodedPublic), "skinThemes") {
		t.Fatalf("public appearance contains removed skin fields: %s", encodedPublic)
	}
	var auditCount int64
	if err := db.Model(&model.AdminAuditEvent{}).Where("action = ?", "appearance.update").Count(&auditCount).Error; err != nil {
		t.Fatal(err)
	}
	if auditCount != 1 {
		t.Fatalf("audit count = %d, want 1", auditCount)
	}
}

func TestAppearanceReusesSingleLogoAcrossThemes(t *testing.T) {
	svc, db, dataDir, admin := newAppearanceTestService(t)
	resources := []model.Resource{
		{ID: "only-light", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/light.png", MimeType: "image/png"},
		{ID: "only-dark", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/dark.png", MimeType: "image/png"},
	}
	if err := db.Create(&resources).Error; err != nil {
		t.Fatal(err)
	}
	writeAppearanceResourceFixtures(t, dataDir, resources)

	lightOnly, err := svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: defaultAppearanceHeroTitle, LogoResourceID: "only-light", LogoFrameEnabled: true})
	if err != nil {
		t.Fatal(err)
	}
	if lightOnly.Public.LogoURL != lightOnly.Public.DarkLogoURL || !lightOnly.Public.LogoConfigured || lightOnly.Public.DarkLogoConfigured {
		t.Fatalf("light-only appearance = %#v", lightOnly.Public)
	}

	darkOnly, err := svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: defaultAppearanceHeroTitle, DarkLogoResourceID: "only-dark", LogoFrameEnabled: true})
	if err != nil {
		t.Fatal(err)
	}
	if darkOnly.Public.LogoURL != darkOnly.Public.DarkLogoURL || !darkOnly.Public.LogoConfigured || !darkOnly.Public.DarkLogoConfigured {
		t.Fatalf("dark-only appearance = %#v", darkOnly.Public)
	}
}

func TestResetAppearanceRestoresBuiltInBrandWithoutDeletingResources(t *testing.T) {
	svc, db, _, admin := newAppearanceTestService(t)
	resource := model.Resource{ID: "brand-logo", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/logo.png", MimeType: "image/png"}
	if err := db.Create(&resource).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UpdateAppearance(admin, AppearanceSetting{
		BrandName:      "HIMA Studio",
		BrandSlug:      "hima-studio",
		AuthHeroTitle:  "把灵感变成故事",
		LogoResourceID: resource.ID,
	}); err != nil {
		t.Fatal(err)
	}

	reset, err := svc.ResetAppearance(admin)
	if err != nil {
		t.Fatal(err)
	}
	if reset.Configured || reset.BrandName != defaultAppearanceBrandName || reset.BrandSlug != defaultAppearanceBrandSlug || reset.AuthHeroTitle != defaultAppearanceHeroTitle || reset.LogoResourceID != "" || reset.DarkLogoResourceID != "" || !reset.LogoFrameEnabled || reset.Public.Revision != "builtin" || reset.Public.LogoConfigured || reset.Public.DarkLogoConfigured {
		t.Fatalf("ResetAppearance() = %#v", reset)
	}
	var resourceCount int64
	if err := db.Model(&model.Resource{}).Where("id = ?", resource.ID).Count(&resourceCount).Error; err != nil {
		t.Fatal(err)
	}
	if resourceCount != 1 {
		t.Fatalf("resource count = %d, want 1", resourceCount)
	}
	var auditCount int64
	if err := db.Model(&model.AdminAuditEvent{}).Where("action = ?", "appearance.reset").Count(&auditCount).Error; err != nil {
		t.Fatal(err)
	}
	if auditCount != 1 {
		t.Fatalf("reset audit count = %d, want 1", auditCount)
	}
}

func TestUpdateAppearanceRejectsAnotherUsersNewResource(t *testing.T) {
	svc, db, _, admin := newAppearanceTestService(t)
	resource := model.Resource{ID: "foreign-logo", UserID: "another-admin", Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/logo.png", MimeType: "image/png"}
	if err := db.Create(&resource).Error; err != nil {
		t.Fatal(err)
	}

	_, err := svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: defaultAppearanceHeroTitle, LogoResourceID: resource.ID})
	if err == nil || !strings.Contains(err.Error(), "当前管理员上传") {
		t.Fatalf("UpdateAppearance() error = %v", err)
	}
}

func TestOpenAppearanceAssetOnlyServesConfiguredSlot(t *testing.T) {
	svc, db, dataDir, admin := newAppearanceTestService(t)
	resource := model.Resource{ID: "brand-logo", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/logo.png", MimeType: "image/png"}
	if err := db.Create(&resource).Error; err != nil {
		t.Fatal(err)
	}
	filePath := filepath.Join(dataDir, "resources", filepath.FromSlash(resource.ObjectKey))
	if err := os.MkdirAll(filepath.Dir(filePath), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filePath, []byte("brand-bytes"), 0o640); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: defaultAppearanceHeroTitle, LogoResourceID: resource.ID}); err != nil {
		t.Fatal(err)
	}

	stream, err := svc.OpenAppearanceAsset(AppearanceAssetLogo, "")
	if err != nil {
		t.Fatal(err)
	}
	stream.Body.Close()
	if stream.Resource.ID != resource.ID {
		t.Fatalf("served resource = %q", stream.Resource.ID)
	}
	if _, err := svc.OpenAppearanceAsset(AppearanceAssetVideo, ""); err == nil {
		t.Fatal("unconfigured video slot unexpectedly served a resource")
	}
}

func TestAppearanceFallsBackWhenConfiguredLogoResourceIsMissing(t *testing.T) {
	svc, db, _, admin := newAppearanceTestService(t)
	value := defaultAppearanceSetting()
	value.BrandName = "HIMA Studio"
	value.BrandSlug = "hima-studio"
	value.LogoResourceID = "missing-logo"
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.SystemSetting{Key: appearanceSettingKey, ValueJSON: string(encoded)}).Error; err != nil {
		t.Fatal(err)
	}

	appearance, err := svc.Appearance()
	if err != nil {
		t.Fatal(err)
	}
	if appearance.LogoConfigured || appearance.LogoURL != defaultAppearanceLogoURL || appearance.DarkLogoURL != defaultAppearanceLogoURL {
		t.Fatalf("missing logo public appearance = %#v", appearance)
	}
	adminAppearance, err := svc.AdminAppearance(admin)
	if err != nil {
		t.Fatal(err)
	}
	if adminAppearance.LogoResourceID != "" || adminAppearance.Public.LogoConfigured {
		t.Fatalf("missing logo admin appearance = %#v", adminAppearance)
	}
}

func TestAppearanceFallsBackWhenLocalLogoFileIsMissing(t *testing.T) {
	svc, db, _, _ := newAppearanceTestService(t)
	resource := model.Resource{ID: "missing-local-logo", UserID: "appearance-admin", Kind: "image", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "brand/missing.png", MimeType: "image/png"}
	if err := db.Create(&resource).Error; err != nil {
		t.Fatal(err)
	}
	value := defaultAppearanceSetting()
	value.LogoResourceID = resource.ID
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.SystemSetting{Key: appearanceSettingKey, ValueJSON: string(encoded)}).Error; err != nil {
		t.Fatal(err)
	}

	appearance, err := svc.Appearance()
	if err != nil {
		t.Fatal(err)
	}
	if appearance.LogoConfigured || appearance.LogoURL != defaultAppearanceLogoURL {
		t.Fatalf("missing local logo public appearance = %#v", appearance)
	}
}

func TestUploadAppearanceLogoAlwaysUsesServerLocalStorage(t *testing.T) {
	svc, db, dataDir, admin := newAppearanceTestService(t)
	requests := make(chan struct{}, 2)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests <- struct{}{}
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer server.Close()
	seedOSSEnabled(t, db, admin.ID, server.URL)
	pngBytes := append([]byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}, bytes.Repeat([]byte{0}, 32)...)

	for _, slot := range []string{AppearanceAssetLogo, AppearanceAssetDarkLogo} {
		resource, err := svc.UploadAppearanceAsset(admin, slot, multipartFileHeader(t, slot+".png", "image/png", pngBytes))
		if err != nil {
			t.Fatalf("UploadAppearanceAsset(%s): %v", slot, err)
		}
		if resource.Provider != "local" || resource.Endpoint != "" || resource.Bucket != "" || resource.StorageSettingID != "" {
			t.Fatalf("UploadAppearanceAsset(%s) storage = %#v", slot, resource)
		}
		if _, err := os.Stat(filepath.Join(dataDir, "resources", filepath.FromSlash(resource.ObjectKey))); err != nil {
			t.Fatalf("UploadAppearanceAsset(%s) local file: %v", slot, err)
		}
	}
	if len(requests) != 0 {
		t.Fatalf("logo upload unexpectedly contacted object storage %d time(s)", len(requests))
	}
}

func TestUpdateAppearanceValidatesLoginCopy(t *testing.T) {
	svc, _, _, admin := newAppearanceTestService(t)

	_, err := svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: ""})
	if err == nil || !strings.Contains(err.Error(), "主标题") {
		t.Fatalf("empty title error = %v", err)
	}
	_, err = svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: defaultAppearanceHeroTitle, AuthHeroDescription: strings.Repeat("文", 161)})
	if err == nil || !strings.Contains(err.Error(), "160") {
		t.Fatalf("long description error = %v", err)
	}
	_, err = svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: "标题\t注入"})
	if err == nil || !strings.Contains(err.Error(), "控制字符") {
		t.Fatalf("control character error = %v", err)
	}
	_, err = svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "HIMA Studio", AuthHeroTitle: defaultAppearanceHeroTitle})
	if err == nil || !strings.Contains(err.Error(), "英文品牌标识") {
		t.Fatalf("invalid slug error = %v", err)
	}
	_, err = svc.UpdateAppearance(admin, AppearanceSetting{BrandName: "HIMA Studio", BrandSlug: "hima-studio", AuthHeroTitle: defaultAppearanceHeroTitle, ICPFilingEnabled: true})
	if err == nil || !strings.Contains(err.Error(), "备案号") {
		t.Fatalf("missing ICP number error = %v", err)
	}
}

func TestAppearancePoliceFilingValidation(t *testing.T) {
	for _, tc := range []struct {
		name    string
		number  string
		enabled bool
		valid   bool
	}{
		{"default", "", false, true},
		{"missing", "", true, false},
		{"complete", "豫公网安备41010202000001号", true, true},
		{"spaces", "豫公网安备 41010202000001 号", true, true},
		{"hidden", "豫公网安备41010202000001号", false, true},
		{"short", "豫公网安备4101020200000号", true, false},
		{"long", "豫公网安备410102020000011号", true, false},
		{"digits only", "41010202000001", false, false},
		{"icp", "豫ICP备2026000000号", true, false},
		{"url", "https://example.com/41010202000001", true, false},
		{"suffix", "豫公网安备41010202000001号?redirect=evil", true, false},
		{"control", "豫公网安备41010202000001号\x00", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			value := defaultAppearanceSetting()
			value.PoliceFilingEnabled, value.PoliceFilingNumber = tc.enabled, tc.number
			err := validateAppearanceSetting(value)
			if (err == nil) != tc.valid {
				t.Fatalf("validation = %v, want valid %v", err, tc.valid)
			}
		})
	}
}

func TestAppearancePoliceFilingPersistenceAndPermissions(t *testing.T) {
	svc, _, _, admin := newAppearanceTestService(t)
	value := defaultAppearanceSetting()
	value.PoliceFilingEnabled = true
	value.PoliceFilingNumber = "  豫公网安备  41010202000001号  "
	value.ICPFilingNumber = "豫ICP备2026000000号"
	user := &model.User{ID: "ordinary-user", Role: model.UserRoleUser, Status: model.UserStatusActive}
	if _, err := svc.UpdateAppearance(user, value); err == nil {
		t.Fatal("ordinary user saved appearance")
	}
	if _, err := svc.AdminAppearance(user); err == nil {
		t.Fatal("ordinary user read admin appearance")
	}
	if _, err := svc.UpdateAppearance(admin, value); err != nil {
		t.Fatal(err)
	}
	saved, err := svc.AdminAppearance(admin)
	if err != nil {
		t.Fatal(err)
	}
	if !saved.PoliceFilingEnabled || saved.PoliceFilingNumber != "豫公网安备  41010202000001号" {
		t.Fatalf("saved = %#v", saved)
	}
	public, err := svc.Appearance()
	if err != nil {
		t.Fatal(err)
	}
	if !public.PoliceFilingEnabled || public.PoliceFilingNumber != saved.PoliceFilingNumber || public.ICPFilingEnabled {
		t.Fatalf("public = %#v", public)
	}
	value = saved.AppearanceSetting
	value.PoliceFilingEnabled = false
	value.ICPFilingEnabled = true
	updated, err := svc.UpdateAppearance(admin, value)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Public.PoliceFilingEnabled || updated.PoliceFilingNumber != saved.PoliceFilingNumber || !updated.Public.ICPFilingEnabled {
		t.Fatalf("disabled = %#v", updated)
	}
}

func TestAppearancePoliceFilingAbsentInExistingSettings(t *testing.T) {
	svc, db, _, _ := newAppearanceTestService(t)
	if err := db.Create(&model.SystemSetting{Key: appearanceSettingKey, ValueJSON: `{"schemaVersion":14,"brandName":"已有站点","icpFilingEnabled":true,"icpFilingNumber":"豫ICP备2026000000号"}`}).Error; err != nil {
		t.Fatal(err)
	}
	public, err := svc.Appearance()
	if err != nil {
		t.Fatal(err)
	}
	if public.PoliceFilingEnabled || public.PoliceFilingNumber != "" || !public.ICPFilingEnabled || public.BrandName != "已有站点" {
		t.Fatalf("existing settings = %#v", public)
	}
}

func TestValidateAppearanceUploadSniffsBytesInsteadOfDeclaredMIME(t *testing.T) {
	pngHeader := multipartFileHeader(t, "logo.png", "text/plain", append([]byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}, bytes.Repeat([]byte{0}, 32)...))
	if mimeType, err := validateAppearanceUpload(AppearanceAssetLogo, pngHeader); err != nil || mimeType != "image/png" {
		t.Fatalf("validateAppearanceUpload(png) = %q, %v", mimeType, err)
	}
	darkPNGHeader := multipartFileHeader(t, "logo-dark.png", "text/plain", append([]byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}, bytes.Repeat([]byte{0}, 32)...))
	if mimeType, err := validateAppearanceUpload(AppearanceAssetDarkLogo, darkPNGHeader); err != nil || mimeType != "image/png" {
		t.Fatalf("validateAppearanceUpload(dark png) = %q, %v", mimeType, err)
	}
	fakeImage := multipartFileHeader(t, "fake.png", "image/png", []byte("not an image"))
	if _, err := validateAppearanceUpload(AppearanceAssetLogo, fakeImage); err == nil {
		t.Fatal("declared image MIME accepted non-image bytes")
	}
	mp4Bytes := append([]byte{0x00, 0x00, 0x00, 0x14}, []byte("ftypisom\x00\x00\x00\x00isom")...)
	mp4Header := multipartFileHeader(t, "hero.mp4", "application/octet-stream", mp4Bytes)
	if mimeType, err := validateAppearanceUpload(AppearanceAssetVideo, mp4Header); err != nil || mimeType != "video/mp4" {
		t.Fatalf("validateAppearanceUpload(mp4) = %q, %v", mimeType, err)
	}
	fakeMP4 := multipartFileHeader(t, "fake.mp4", "video/mp4", append([]byte{0x00, 0x00, 0x10, 0x00}, []byte("ftypisom")...))
	if _, err := validateAppearanceUpload(AppearanceAssetVideo, fakeMP4); err == nil {
		t.Fatal("invalid MP4 box size accepted")
	}
}

func multipartFileHeader(t *testing.T, name string, contentType string, data []byte) *multipart.FileHeader {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	header := make(textproto.MIMEHeader)
	header.Set("Content-Disposition", `form-data; name="file"; filename="`+name+`"`)
	header.Set("Content-Type", contentType)
	part, err := writer.CreatePart(header)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/", &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	if err := req.ParseMultipartForm(int64(body.Len()) + 1024); err != nil {
		t.Fatal(err)
	}
	return req.MultipartForm.File["file"][0]
}

func writeAppearanceResourceFixtures(t *testing.T, dataDir string, resources []model.Resource) {
	t.Helper()
	for _, resource := range resources {
		if resource.Provider != "local" {
			continue
		}
		filePath := filepath.Join(dataDir, "resources", filepath.FromSlash(resource.ObjectKey))
		if err := os.MkdirAll(filepath.Dir(filePath), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filePath, []byte(resource.ID), 0o640); err != nil {
			t.Fatal(err)
		}
	}
}

func newAppearanceTestService(t *testing.T) (*Service, *gorm.DB, string, *model.User) {
	t.Helper()
	db, err := gorm.Open(sqlite.Open("file:"+newID()+"?mode=memory&cache=shared"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err := database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	admin := &model.User{ID: "appearance-admin", Username: "appearance-admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	if err := db.Create(admin).Error; err != nil {
		t.Fatal(err)
	}
	dataDir := t.TempDir()
	return New(repository.New(db), dataDir), db, dataDir, admin
}
