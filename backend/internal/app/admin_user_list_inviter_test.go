package app

import (
	"encoding/json"
	"errors"
	"testing"
	"time"

	"infinite-canvas/backend/internal/model"
)

func TestAdminUserListInviter(t *testing.T) {
	svc, db, actor := quotaTestService(t, "sqlite")
	assertInviter := func(t *testing.T, wantID, wantUsername string) {
		t.Helper()
		page, err := svc.AdminUsers(actor, AdminListQuery{Keyword: "usrone", Page: 1, Limit: 20})
		if err != nil {
			t.Fatal(err)
		}
		if len(page.Users) != 1 || page.Total != 1 {
			t.Fatalf("unexpected filtered page: %+v", page)
		}
		user := page.Users[0]
		data, err := json.Marshal(user)
		if err != nil {
			t.Fatal(err)
		}
		var response map[string]json.RawMessage
		if err := json.Unmarshal(data, &response); err != nil {
			t.Fatal(err)
		}
		if wantID == "" {
			if user.Inviter != nil || string(response["inviter"]) != "null" {
				t.Fatalf("expected explicit null inviter: %s", data)
			}
			return
		}
		if user.Inviter == nil || user.Inviter.ID != wantID || user.Inviter.Username != wantUsername {
			t.Fatalf("inviter = %+v, want %s / %s", user.Inviter, wantID, wantUsername)
		}
		var summary map[string]any
		if err := json.Unmarshal(response["inviter"], &summary); err != nil || len(summary) != 2 {
			t.Fatalf("expected only inviter identity: %s, %v", response["inviter"], err)
		}
	}

	t.Run("missing profile", func(t *testing.T) {
		assertInviter(t, "", "")
		var count int64
		if err := db.Model(&model.ReferralProfile{}).Count(&count).Error; err != nil || count != 0 {
			t.Fatalf("list read created referral profile: %d, %v", count, err)
		}
	})
	t.Run("unbound profile", func(t *testing.T) {
		if err := db.Create(&model.ReferralProfile{UserID: "one", Code: "ABC234"}).Error; err != nil {
			t.Fatal(err)
		}
		assertInviter(t, "", "")
	})
	t.Run("bound inviter outside filtered list", func(t *testing.T) {
		if err := db.Model(&model.ReferralProfile{}).Where("user_id = ?", "one").Update("inviter_id", "two").Error; err != nil {
			t.Fatal(err)
		}
		assertInviter(t, "two", "usrtwo")
	})
	t.Run("disabled and renamed inviter", func(t *testing.T) {
		if err := db.Model(&model.User{}).Where("id = ?", "two").Updates(map[string]any{"status": model.UserStatusDisabled, "username": "renamed"}).Error; err != nil {
			t.Fatal(err)
		}
		assertInviter(t, "two", "renamed")
	})
	t.Run("pagination retains totals and row ownership", func(t *testing.T) {
		for i, id := range []string{"one", "two"} {
			if err := db.Model(&model.User{}).Where("id = ?", id).Update("created_at", time.Unix(int64(i+1), 0)).Error; err != nil {
				t.Fatal(err)
			}
		}
		for pageNumber, wantID := range []string{"two", "one"} {
			page, err := svc.AdminUsers(actor, AdminListQuery{Page: pageNumber + 1, Limit: 1})
			if err != nil {
				t.Fatal(err)
			}
			if page.Total != 2 || page.Page != pageNumber+1 || page.Limit != 1 || len(page.Users) != 1 || page.Users[0].ID != wantID {
				t.Fatalf("unexpected page: %+v", page)
			}
			if (page.Users[0].Inviter != nil) != (wantID == "one") {
				t.Fatalf("inviter attached to wrong row: %+v", page.Users[0])
			}
		}
		page, err := svc.AdminUsers(actor, AdminListQuery{Page: 3, Limit: 1})
		if err != nil || page.Total != 2 || len(page.Users) != 0 {
			t.Fatalf("unexpected empty page: %+v, %v", page, err)
		}
	})
	t.Run("deleted inviter", func(t *testing.T) {
		if err := db.Delete(&model.User{}, "id = ?", "two").Error; err != nil {
			t.Fatal(err)
		}
		assertInviter(t, "", "")
	})
	t.Run("scoped user management permission suffices", func(t *testing.T) {
		scoped := &model.User{ID: "scoped", Role: model.UserRoleAdmin, AdminLevel: model.AdminLevelScoped, AdminPermissions: []model.AdminPermission{model.AdminPermissionUsers}}
		if _, err := svc.AdminUsers(scoped, AdminListQuery{}); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("query failure propagates without affecting administrators", func(t *testing.T) {
		if err := db.Migrator().DropTable(&model.ReferralProfile{}); err != nil {
			t.Fatal(err)
		}
		if _, err := svc.AdminUsers(actor, AdminListQuery{}); err == nil {
			t.Fatal("failed inviter query presented as no inviter")
		}
		page, err := svc.Administrators(actor, AdminListQuery{})
		if err != nil || len(page.Users) != 1 {
			t.Fatalf("administrator list affected: %+v, %v", page, err)
		}
		data, err := json.Marshal(page.Users[0])
		if err != nil {
			t.Fatal(err)
		}
		var response map[string]json.RawMessage
		if err := json.Unmarshal(data, &response); err != nil {
			t.Fatal(err)
		}
		if _, exists := response["inviter"]; exists {
			t.Fatal("inviter field leaked into administrator list")
		}
	})
}

func TestAdminUserListInviterRequiresPermission(t *testing.T) {
	for _, actor := range []*model.User{
		nil,
		{ID: "user", Role: model.UserRoleUser},
		{ID: "scoped", Role: model.UserRoleAdmin, AdminLevel: model.AdminLevelScoped, AdminPermissions: []model.AdminPermission{model.AdminPermissionChannels}},
	} {
		_, err := (&Service{}).AdminUsers(actor, AdminListQuery{})
		var appErr *AppError
		if !errors.As(err, &appErr) || (appErr.Status != 401 && appErr.Status != 403) {
			t.Fatalf("expected permission error, got %v", err)
		}
	}
}
