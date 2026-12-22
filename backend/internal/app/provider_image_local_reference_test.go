package app

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/protocol"
)

func TestOpenAIImageObjectReferenceSentAsMultipart(t *testing.T) {
	allowLoopbackProviderTest(t)
	service, db, imageBytes := cloudAgentVisionFixture(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/private-bucket/ref-one.png":
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(imageBytes)
		case r.Method == http.MethodPost && r.URL.Path == "/v1/images/edits":
			if err := r.ParseMultipartForm(1 << 20); err != nil {
				t.Error(err)
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			defer r.MultipartForm.RemoveAll()
			file, _, err := r.FormFile("image")
			if err != nil {
				t.Error(err)
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			defer file.Close()
			if pixels, err := io.ReadAll(file); err != nil || !bytes.Equal(pixels, imageBytes) {
				t.Errorf("multipart reference did not contain the stored image: %v", err)
			}
			if r.FormValue("model") != "gemini-nano-banana-3" {
				t.Errorf("model = %q", r.FormValue("model"))
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{"data": []map[string]string{{"b64_json": base64.StdEncoding.EncodeToString(imageBytes)}}})
		default:
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(server.Close)
	setting, err := json.Marshal(ossSettingValue{
		Enabled: true, Provider: s3Provider, Endpoint: server.URL, Region: "us-east-1", Bucket: "private-bucket",
		AccessKeyID: "test-id", AccessKeySecret: "test-secret",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := service.repo.SaveSystemSetting(&model.SystemSetting{Key: ossSettingKey, ValueJSON: string(setting)}); err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.Resource{}).Where("id = ?", "ref-one").Updates(map[string]any{
		"provider": s3Provider, "endpoint": server.URL, "bucket": "private-bucket",
	}).Error; err != nil {
		t.Fatal(err)
	}
	input := canvasGenerationInput{
		Mode: "image", Prompt: "Edit the reference image",
		Config: providerConfig{InterfaceType: "openai-image", Model: "gemini-nano-banana-3", BaseURL: server.URL, APIKey: "test-key"},
		ReferenceImages: []providerMedia{{Name: "reference.png", StorageKey: "resource:ref-one",
			URL: "https://stale.example.invalid/reference.png", DataURL: "data:image/png;base64,ZmFrZQ=="}},
	}
	ctx := ensureOfficialProtocolAdapter(context.Background(), input.Config.InterfaceType)
	if err := service.hydrateGenerationMedia("user", &input, providerMediaHydrationPolicyFor(ctx, input)); err != nil {
		t.Fatal(err)
	}
	if ref := input.ReferenceImages[0]; ref.URL != "" || ref.DataURL != dataURL("image/png", imageBytes) {
		t.Fatal("object storage reference did not hydrate from the authorized original")
	}
	if _, err := runImageTask(ctx, input); err != nil {
		t.Fatal(err)
	}
}

func TestOpenAIImageLocalReferencesWithoutPublicURL(t *testing.T) {
	service, _, imageBytes := cloudAgentVisionFixture(t)
	t.Setenv("CANVAS_PUBLIC_BASE_URL", "")
	input := canvasGenerationInput{
		Mode: "image", Prompt: "Keep the character consistent with @图片1",
		Config:          providerConfig{InterfaceType: string(model.ChannelInterfaceOpenAIImage), Model: "test-image"},
		ReferenceImages: []providerMedia{{ID: "character", StorageKey: "resource:ref-one", DataURL: "data:image/png;base64,ZmFrZQ=="}},
	}
	ctx := ensureOfficialProtocolAdapter(context.Background(), input.Config.InterfaceType)
	policy := providerMediaHydrationPolicyFor(ctx, input)
	if policy.requireURL || policy.preferURL || !policy.imageOnly || !policy.ownedInlineOnly || policy.maxBytes <= 0 {
		t.Fatal("OpenAI references must use stored image bytes and enforce the image boundary")
	}
	if err := service.hydrateGenerationMedia("user", &input, policy); err != nil {
		t.Fatal(err)
	}
	want := "data:image/png;base64," + base64.StdEncoding.EncodeToString(imageBytes)
	if input.ReferenceImages[0].DataURL != want || input.ReferenceImages[0].URL != "" {
		t.Fatal("reference did not hydrate from the authorized local resource")
	}
	adapter, ok := declarativeProtocolAdapterForContext(ctx, input.Config.InterfaceType)
	if !ok {
		t.Fatal("OpenAI image adapter is missing")
	}
	request, err := adapter.BuildCreate(ctx, protocol.RequestContext{Request: protocolRequestFromInput(input)})
	if err != nil {
		t.Fatal(err)
	}
	if request.Path != "/v1/images/edits" || request.ContentType != "multipart/form-data" || len(request.Files) != 1 || request.Files[0].Name != "image" || request.Files[0].Reference.DataURL != want {
		t.Fatal("image edit request did not retain inline image bytes as a multipart file")
	}
	foreign := canvasGenerationInput{ReferenceImages: []providerMedia{{StorageKey: "resource:ref-one"}}}
	if err := service.hydrateGenerationMedia("other-user", &foreign, policy); err == nil {
		t.Fatal("another user's reference resource was accepted")
	}
	bare := canvasGenerationInput{ReferenceImages: []providerMedia{{DataURL: want}}}
	if err := service.hydrateGenerationMedia("user", &bare, policy); err == nil {
		t.Fatal("untracked inline bytes bypassed resource ownership")
	}
}

func TestOpenAIImageInlineReferencesEnforceStoredResourceBoundary(t *testing.T) {
	for _, scenario := range []struct {
		name     string
		updates  map[string]any
		maxBytes int64
	}{
		{"not ready", map[string]any{"status": "uploading"}, 0},
		{"not an image", map[string]any{"mime_type": "video/mp4"}, 0},
		{"exceeds limit", nil, 1},
		{"unreadable object cannot use injected bytes", map[string]any{"provider": "not-a-provider"}, 0},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			service, db, _ := cloudAgentVisionFixture(t)
			if scenario.updates != nil {
				if err := db.Model(&model.Resource{}).Where("id = ?", "ref-one").Updates(scenario.updates).Error; err != nil {
					t.Fatal(err)
				}
			}
			input := canvasGenerationInput{Mode: "image", Config: providerConfig{InterfaceType: "openai-image", Model: "image"}, ReferenceImages: []providerMedia{{StorageKey: "resource:ref-one", DataURL: "data:image/png;base64,ZmFrZQ=="}}}
			policy := providerMediaHydrationPolicyFor(ensureOfficialProtocolAdapter(context.Background(), "openai-image"), input)
			if scenario.maxBytes > 0 {
				policy.maxBytes = scenario.maxBytes
			}
			if err := service.hydrateGenerationMedia("user", &input, policy); err == nil {
				t.Fatal("invalid stored resource was accepted")
			}
		})
	}
}
