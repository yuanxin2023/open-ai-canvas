package app

import (
	"bytes"
	"encoding/base64"
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"infinite-canvas/backend/internal/assets"
	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/outbound/outboundtest"
)

func TestCOSInternalPlatformSwitch(t *testing.T) {
	outboundtest.PublicDNS(t, "files.example.com", "history.example.com")
	svc := newResourceTestService(t)
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin}
	req := OSSSettingRequest{Enabled: true, Provider: "tencent", Bucket: "assets-1234567890", Region: "ap-shanghai", Endpoint: "https://files.example.com", AccessKeyID: "test", AccessKeySecret: "test", AllowUserS3: true}
	if _, err := svc.UpdateOSSSetting(admin, req); err != nil {
		t.Fatal(err)
	}
	_, saved, err := svc.readOSSSetting()
	if err != nil {
		t.Fatal(err)
	}
	location, err := svc.upsertStorageLocation("platform", "", saved)
	if err != nil {
		t.Fatal(err)
	}
	resource := model.Resource{ID: "reference", UserID: admin.ID, Provider: "tencent", Kind: "image", Status: "ready", MimeType: "image/png", StorageSettingID: location.ID, Endpoint: saved.Endpoint, Bucket: saved.Bucket, ObjectKey: "images/history.png"}
	if err := svc.repo.CreateResource(&resource); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	location.TestedAt = &now
	location.TestedDigest = storageTestDigest(saved)
	if err := svc.repo.SaveStorageLocation(location); err != nil {
		t.Fatal(err)
	}
	req.COSInternal = true
	req.AccessKeySecret = ""
	user := &model.User{ID: "user", Role: model.UserRoleUser}
	if _, err := svc.TestAdminOSSSetting(user, req); err == nil {
		t.Fatal("non-admin tested platform COS")
	}
	if _, err := svc.UpdateOSSSetting(user, req); err == nil {
		t.Fatal("non-admin changed platform COS")
	}
	if _, err := svc.UpdateOSSSetting(admin, req); err == nil {
		t.Fatal("public test authorized internal transport")
	}
	if _, err := svc.UpdateUserOSSSetting(admin, req); err == nil {
		t.Fatal("personal setting accepted private route")
	}
	if _, err := svc.TestUserOSSSetting(admin, req); err == nil {
		t.Fatal("personal test accepted private route")
	}
	oldPut, oldGet, oldDelete := putOSSObject, getOSSObjectRange, deleteTencentCOSObject
	defer func() { putOSSObject, getOSSObjectRange, deleteTencentCOSObject = oldPut, oldGet, oldDelete }()
	var actions []string
	expectedSecret := saved.AccessKeySecret
	check := func(v ossSettingValue, op string) {
		if !v.COSInternal || v.Endpoint != saved.Endpoint || v.AccessKeySecret != expectedSecret {
			t.Fatalf("bad %s route or credentials", op)
		}
		actions = append(actions, op)
	}
	putOSSObject = func(v ossSettingValue, key, mime string, size int64, body io.Reader) (string, error) {
		check(v, "put")
		return "etag", nil
	}
	getOSSObjectRange = func(v ossSettingValue, key, r string) (*ossObjectStream, error) {
		check(v, "get")
		return &ossObjectStream{Body: io.NopCloser(strings.NewReader("open")), StatusCode: http.StatusPartialContent}, nil
	}
	deleteTencentCOSObject = func(v ossSettingValue, key string) error { check(v, "delete"); return nil }
	if result, err := svc.TestAdminOSSSetting(admin, req); err != nil || !result.OK || strings.Join(actions, ",") != "put,get,delete" {
		t.Fatalf("connection test: %v %v", actions, err)
	}
	checkResource := func(r model.Resource, want bool) {
		t.Helper()
		v, err := svc.ossSettingForResource(r.UserID, &r)
		if err != nil || v.COSInternal != want || v.Endpoint != r.Endpoint {
			t.Fatalf("history route want %v, got %v: %v", want, v.COSInternal, err)
		}
	}
	checkResource(resource, false)
	changed := req
	changed.AccessKeySecret = "changed"
	if _, err := svc.UpdateOSSSetting(admin, changed); err == nil {
		t.Fatal("stale connection test accepted")
	}
	if current, err := svc.UpdateOSSSetting(admin, req); err != nil || !current.COSInternal || current.StorageLocationID != location.ID {
		t.Fatalf("enable: %v", err)
	}
	checkResource(resource, true)
	expectedSecret = changed.AccessKeySecret
	if _, err := svc.TestAdminOSSSetting(admin, changed); err != nil {
		t.Fatal(err)
	}
	if v, err := svc.ossSettingForResource(admin.ID, &resource); err != nil || v.AccessKeySecret != saved.AccessKeySecret {
		t.Fatal("testing a draft replaced the live credentials")
	}
	if current, err := svc.AdminOSSSetting(admin); err != nil || current.TestedAt != nil {
		t.Fatal("draft test was displayed as verification of the saved setting")
	}
	if _, err := svc.UpdateOSSSetting(admin, changed); err != nil {
		t.Fatal(err)
	}
	if v, err := svc.ossSettingForResource(admin.ID, &resource); err != nil || v.AccessKeySecret != changed.AccessKeySecret {
		t.Fatal("saving a tested rotation did not apply the new credentials")
	}
	unbound := resource
	unbound.StorageSettingID = ""
	checkResource(unbound, true)
	for _, purpose := range []assets.AccessPurpose{assets.PurposeDisplay, assets.PurposeCopy, assets.PurposeDownload, assets.PurposeProvider} {
		a, err := svc.resolveResourceAccess(&resource, ResourceAccessOptions{Purpose: purpose, DownloadName: "history.png"})
		if err != nil {
			t.Fatal(err)
		}
		u, err := url.Parse(a.URL)
		if err != nil || a.Delivery != assets.DeliveryOrigin || u.Host != "files.example.com" || u.Query().Get("q-signature") == "" {
			t.Fatalf("%s lost public signature", purpose)
		}
	}
	media := providerMedia{StorageKey: "resource:" + resource.ID}
	if err := svc.hydrateProviderMedia(admin.ID, &media, providerMediaHydrationPolicy{preferURL: true}); err != nil || !strings.HasPrefix(media.URL, saved.Endpoint+"/") {
		t.Fatalf("model URL: %v", err)
	}
	pixels := textModelTestNoisyPNG(t, 4, 4, false)
	oldOrigin := getOriginOSSObjectRange
	defer func() { getOriginOSSObjectRange = oldOrigin }()
	getOriginOSSObjectRange = func(v ossSettingValue, key, r string) (*ossObjectStream, error) {
		check(v, "reference")
		if key != resource.ObjectKey {
			t.Errorf("wrong reference key %s", key)
		}
		return &ossObjectStream{Body: io.NopCloser(bytes.NewReader(pixels)), StatusCode: http.StatusOK}, nil
	}
	inline := providerMedia{StorageKey: "resource:" + resource.ID}
	if err := svc.hydrateProviderMedia(admin.ID, &inline, providerMediaHydrationPolicy{forceBase64: true}); err != nil || inline.DataURL != "data:image/png;base64,"+base64.StdEncoding.EncodeToString(pixels) {
		t.Fatalf("model pixels: %v", err)
	}
	for _, tc := range []struct {
		scope, region, bucket string
		want                  bool
	}{
		{"platform", saved.Region, saved.Bucket, true},
		{"platform", "ap-guangzhou", saved.Bucket, false},
		{"platform", saved.Region, "other-1234567890", false},
		{"user", saved.Region, saved.Bucket, false},
	} {
		history := saved
		history.Region, history.Bucket, history.Endpoint = tc.region, tc.bucket, "https://history.example.com"
		owner := ""
		if tc.scope == "user" {
			owner = admin.ID
		}
		loc, err := svc.upsertStorageLocation(tc.scope, owner, history)
		if err != nil {
			t.Fatal(err)
		}
		r := resource
		r.StorageSettingID, r.Endpoint, r.Bucket = loc.ID, history.Endpoint, history.Bucket
		checkResource(r, tc.want)
	}
	req.COSInternal = false
	if _, err := svc.UpdateOSSSetting(admin, req); err != nil {
		t.Fatal(err)
	}
	checkResource(resource, false)
}
