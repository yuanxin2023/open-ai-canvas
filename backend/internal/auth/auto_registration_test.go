package auth

import (
	"errors"
	"testing"

	"infinite-canvas/backend/internal/kernel"
	"infinite-canvas/backend/internal/model"

	"gorm.io/gorm"
)

func seedRegistrationSetting(t *testing.T, db *gorm.DB, valueJSON string) {
	t.Helper()
	if err := db.Create(&model.User{ID: "admin", Username: "admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.SystemSetting{Key: registrationSettingKey, ValueJSON: valueJSON}).Error; err != nil {
		t.Fatal(err)
	}
}

func TestLoginAutoRegisterSignalsUnknownAccount(t *testing.T) {
	svc, db := newRegistrationTestService(t)
	seedRegistrationSetting(t, db, `{"enabled":true}`)

	_, err := svc.Login(LoginRequest{Username: "member@example.com", Password: "password", AutoRegister: true})
	var appErr *kernel.AppError
	if !errors.As(err, &appErr) || appErr.Reason != kernel.ReasonAccountNotRegistered || appErr.Details["accountKind"] != "email" {
		t.Fatalf("Login() error = %#v", err)
	}
	// 未声明一体表单的旧客户端保持原有提示。
	_, err = svc.Login(LoginRequest{Username: "member@example.com", Password: "password"})
	if !errors.As(err, &appErr) || appErr.Status != 401 {
		t.Fatalf("Login() without autoRegister error = %#v", err)
	}
}

func TestLoginAutoRegisterKeepsGenericErrorWhenRegistrationClosed(t *testing.T) {
	svc, db := newRegistrationTestService(t)
	seedRegistrationSetting(t, db, `{"enabled":false}`)
	_, err := svc.Login(LoginRequest{Username: "new-member", Password: "password", AutoRegister: true})
	var appErr *kernel.AppError
	if !errors.As(err, &appErr) || appErr.Status != 401 || appErr.Reason == kernel.ReasonAccountNotRegistered {
		t.Fatalf("Login() error = %#v", err)
	}
}

func TestEmailFirstRegistrationRejectsLegacyVerificationBypass(t *testing.T) {
	svc, db := newRegistrationTestService(t)
	seedRegistrationSetting(t, db, `{"enabled":true,"emailRequired":false,"emailVerificationRequired":false}`)
	for _, req := range []RegisterRequest{
		{Username: "member", Password: "password", AcceptedTerms: true},
		{Email: "writer@example.com", Password: "password", AcceptedTerms: true},
	} {
		if _, err := svc.Register(req); err == nil {
			t.Fatal("legacy flags bypassed email-first verification")
		}
	}
	var count int64
	if err := db.Model(&model.User{}).Count(&count).Error; err != nil || count != 1 {
		t.Fatalf("rejected signup wrote a user: %d / %v", count, err)
	}
	var delivered string
	svc.SetMailSender(func(_ EmailSettingValue, _, _, body string) error { delivered = codeFromEmailBody(body); return nil })
	if err := svc.SendRegistrationEmailCode(EmailCodeRequest{Email: "writer@example.com"}); err != nil {
		t.Fatal(err)
	}
	result, err := svc.Register(RegisterRequest{Email: "Writer@example.com", EmailCode: delivered, Password: "password", AcceptedTerms: true})
	if err != nil {
		t.Fatal(err)
	}
	if result.User.Email != "writer@example.com" || result.User.EmailVerifiedAt == nil || ValidateUsername(result.User.Username) != nil {
		t.Fatalf("email-first registration: %#v", result.User)
	}
}

func TestRegisterLegacySettingStillRequiresVerification(t *testing.T) {
	svc, db := newRegistrationTestService(t)
	seedRegistrationSetting(t, db, `{"enabled":true}`)
	if _, err := svc.Register(RegisterRequest{Username: "member", Email: "member@example.com", Password: "password", AcceptedTerms: true}); err == nil {
		t.Fatal("legacy setting registered without verification code")
	}
}

func TestRegistrationSettingsCannotDisableEmailFirstRequirements(t *testing.T) {
	svc, db := newRegistrationTestService(t)
	admin := &model.User{ID: "root", Username: "root", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	for _, req := range []RegistrationSettingRequest{
		{Enabled: true, EmailRequired: boolPtr(false)},
		{Enabled: true, EmailVerificationRequired: boolPtr(false)},
	} {
		if _, err := svc.UpdateRegistrationSetting(admin, req); err == nil {
			t.Fatal("administrator disabled email-first verification")
		}
	}
	var count int64
	if err := db.Model(&model.SystemSetting{}).Where("key = ?", registrationSettingKey).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("rejected setting was persisted: %d / %v", count, err)
	}
	saved, err := svc.UpdateRegistrationSetting(admin, RegistrationSettingRequest{Enabled: true})
	if err != nil || !saved.EmailRequired || !saved.EmailVerificationRequired {
		t.Fatalf("effective policy: %#v / %v", saved, err)
	}
}
