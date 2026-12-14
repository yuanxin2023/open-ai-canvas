package auth

import (
	"encoding/json"
	"errors"

	"gorm.io/gorm"

	"infinite-canvas/backend/internal/kernel"
	"infinite-canvas/backend/internal/model"
)

const authPolicyKey = "auth_verification_policy"

type VerificationPolicy struct {
	SMSLogin                bool `json:"smsLogin"`
	SMSPasswordReset        bool `json:"smsPasswordReset,omitempty"`
	EmailLogin              bool `json:"emailLogin"`
	SMSRegistration         bool `json:"smsRegistration"`
	EmailRegistration       bool `json:"emailRegistration"`
	SMSAndEmailRegistration bool `json:"smsAndEmailRegistration"`
}

func (s *Service) verificationPolicy() (VerificationPolicy, error) {
	setting, err := s.repo.SystemSetting(authPolicyKey)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return VerificationPolicy{EmailRegistration: true}, nil
	}
	if err != nil {
		return VerificationPolicy{}, err
	}
	var p VerificationPolicy
	if json.Unmarshal([]byte(setting.ValueJSON), &p) != nil {
		return p, kernel.NewAppError(503, "登录注册策略格式无效")
	}
	if p.SMSRegistration {
		p.SMSRegistration = false
		p.EmailRegistration = !p.SMSAndEmailRegistration
	}
	return p, nil
}
func (s *Service) AdminVerificationPolicy(actor *model.User) (*VerificationPolicy, error) {
	if err := s.host.RequireAdminPermission(actor, model.AdminPermissionAccess); err != nil {
		return nil, err
	}
	p, err := s.verificationPolicy()
	return &p, err
}
func (s *Service) UpdateVerificationPolicy(actor *model.User, p VerificationPolicy) (*VerificationPolicy, error) {
	if err := s.host.RequireAdminPermission(actor, model.AdminPermissionAccess); err != nil {
		return nil, err
	}
	if p.SMSRegistration {
		return nil, kernel.BadAuthRequest("注册必须验证邮箱")
	}
	if p.SMSAndEmailRegistration && p.EmailRegistration {
		return nil, kernel.BadAuthRequest("短信+邮箱同时验证不能与仅邮箱验证同时开启")
	}
	previous, err := s.verificationPolicy()
	if err != nil {
		return nil, err
	}
	// An already configured method may be unavailable. Let admins enable an
	// independent method without first discarding the dormant configuration.
	if (p.EmailLogin && !previous.EmailLogin) || (p.EmailRegistration && !previous.EmailRegistration) || (p.SMSAndEmailRegistration && !previous.SMSAndEmailRegistration) {
		enabled, err := s.EmailEnabled()
		if err != nil {
			return nil, err
		}
		if !enabled {
			return nil, kernel.BadAuthRequest("请先配置并开启邮件服务")
		}
	}
	for scene, required := range map[string]bool{"login": p.SMSLogin && !previous.SMSLogin, "register": p.SMSAndEmailRegistration && !previous.SMSAndEmailRegistration, passwordResetPurpose: p.SMSPasswordReset && !previous.SMSPasswordReset} {
		if !required {
			continue
		}
		enabled, err := s.smsAvailable(scene)
		if err != nil {
			return nil, err
		}
		if !enabled {
			return nil, kernel.BadAuthRequest("请先启用短信插件并配置对应场景的短信渠道：" + scene)
		}
	}
	encoded, _ := json.Marshal(p)
	if err := s.repo.SaveSystemSetting(&model.SystemSetting{Key: authPolicyKey, ValueJSON: string(encoded), UpdatedBy: actor.ID}); err != nil {
		return nil, err
	}
	return &p, nil
}
func (s *Service) smsAvailable(scene string) (bool, error) {
	if s.sms == nil {
		return false, nil
	}
	return s.sms.Available(scene)
}
func (p VerificationPolicy) allows(purpose, method string) bool {
	if purpose == passwordResetPurpose {
		return method == "sms" && p.SMSPasswordReset
	}
	if purpose == "bind" {
		return method == "sms" || method == "email"
	}
	if purpose == "login" {
		return (method == "sms" && p.SMSLogin) || (method == "email" && p.EmailLogin)
	}
	if purpose == "register" {
		if p.SMSAndEmailRegistration {
			return method == "sms_email"
		}
		return method == "email" && p.EmailRegistration
	}
	return false
}
func (p VerificationPolicy) hash() string { raw, _ := json.Marshal(p); return HashToken(string(raw)) }

// availableRegistrationMethods 返回策略开启且发送能力就绪的注册验证方式，与公开设置的过滤口径一致。
func (s *Service) availableRegistrationMethods() ([]string, error) {
	p, err := s.verificationPolicy()
	if err != nil {
		return nil, err
	}
	emailEnabled, err := s.EmailEnabled()
	if err != nil {
		return nil, err
	}
	smsEnabled, err := s.smsAvailable("register")
	if err != nil {
		return nil, err
	}
	if p.SMSAndEmailRegistration {
		if smsEnabled && emailEnabled {
			return []string{"sms_email"}, nil
		}
		return nil, nil
	}
	if p.EmailRegistration && emailEnabled {
		return []string{"email"}, nil
	}
	return nil, nil
}
