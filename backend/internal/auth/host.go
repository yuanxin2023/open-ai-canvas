package auth

import (
	"context"
	"net/http"
	"strings"
	"sync"
	"time"

	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/repository"
)

const DefaultBrandName = "AI 创作工作台"

// Host 由组合根注入，避免 auth → service 回环。
type Host interface {
	RequireAdminPermission(user *model.User, permission model.AdminPermission) error
	EncryptSecret(value string) (string, error)
	DecryptSecret(value string) (string, error)
	SettingsEncryptionKey() ([]byte, error)
	BrandName() string
	EnsureSignupBonus(userID string) error
	RecordActivity(userID string, event string, count int)
	AllowRequest(ctx context.Context, key string, limit int, window time.Duration) (bool, error)
	RequestRetryAfter(ctx context.Context, key string, window time.Duration) time.Duration
}

type nopHost struct{}

func (nopHost) RequireAdminPermission(user *model.User, permission model.AdminPermission) error {
	return nil
}
func (nopHost) EncryptSecret(value string) (string, error) {
	return value, nil
}
func (nopHost) DecryptSecret(value string) (string, error) {
	return value, nil
}
func (nopHost) SettingsEncryptionKey() ([]byte, error) { return nil, nil }
func (nopHost) BrandName() string                      { return DefaultBrandName }
func (nopHost) EnsureSignupBonus(string) error         { return nil }
func (nopHost) RecordActivity(string, string, int)     {}
func (nopHost) AllowRequest(context.Context, string, int, time.Duration) (bool, error) {
	return true, nil
}
func (nopHost) RequestRetryAfter(context.Context, string, time.Duration) time.Duration {
	return 0
}

type Service struct {
	repo                *repository.Repository
	host                Host
	mailSender          func(EmailSettingValue, string, string, string) error
	turnstileHTTPClient *http.Client
	geetestHTTPClient   *http.Client
	emailCodeMu         sync.Mutex
	registrationMu      sync.Mutex
	libtvMu             sync.Mutex
	libtv               *libTVRuntime
	sms                 SMSDelivery
	wechatHTTPClient    *http.Client
}

// SetTurnstileHTTPClient is intended for tests and controlled embedders. The
// production path uses a short-lived client with a fixed Cloudflare endpoint.
func (s *Service) SetTurnstileHTTPClient(client *http.Client) {
	if s == nil {
		return
	}
	s.turnstileHTTPClient = client
}

func (s *Service) SetGeetestHTTPClient(client *http.Client) {
	if s != nil {
		s.geetestHTTPClient = client
	}
}

type SMSDelivery interface {
	Available(string) (bool, error)
	SendCode(context.Context, string, string, string) error
}

func (s *Service) SetSMSDelivery(delivery SMSDelivery) { s.sms = delivery }

func New(repo *repository.Repository, host Host, mailSender func(EmailSettingValue, string, string, string) error) *Service {
	if host == nil {
		host = nopHost{}
	}
	return &Service{repo: repo, host: host, mailSender: mailSender}
}

func (s *Service) SetMailSender(fn func(EmailSettingValue, string, string, string) error) {
	if s == nil {
		return
	}
	s.mailSender = fn
}

type brandHost struct {
	nopHost
	name string
}

func (h brandHost) BrandName() string {
	if strings.TrimSpace(h.name) == "" {
		return DefaultBrandName
	}
	return h.name
}
