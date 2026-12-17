package protocol

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

const promptHubsNativeID = "prompt-hubs-gpt-image-native"

func promptHubsNativeAdapter(t *testing.T) Adapter {
	t.Helper()
	root := filepath.Join("..", "..", "..", "plugin-packages")
	raw, err := os.ReadFile(filepath.Join(root, promptHubsNativeID+".yingce-plugin"))
	if err != nil {
		t.Fatal(err)
	}
	pkg, err := ParsePluginPackage(raw)
	if err != nil {
		t.Fatal(err)
	}
	source, err := os.ReadFile(filepath.Join(root, promptHubsNativeID, "manifest.json"))
	if err != nil || !bytes.Equal(bytes.TrimSpace(source), bytes.TrimSpace(pkg.ManifestRaw)) {
		t.Fatalf("package does not match source: %v", err)
	}
	var manifest map[string]any
	if err := json.Unmarshal(pkg.ManifestRaw, &manifest); err != nil {
		t.Fatal(err)
	}
	provider := manifest["contributes"].(map[string]any)["providers"].([]any)[0]
	contract, err := json.Marshal(provider)
	if err != nil || bytes.Contains(contract, []byte(`"requestBindings"`)) || bytes.Contains(contract, []byte(`bindings.`)) || bytes.Contains(contract, []byte(`$countMatches`)) {
		t.Fatalf("plugin requires unsupported old-host expression features: %v", err)
	}
	adapters, err := LoadInstalledProviders(pkg.ManifestRaw, nil)
	if err != nil || len(adapters) != 1 {
		t.Fatalf("adapters=%v err=%v", adapters, err)
	}
	a := adapters[0]
	m := a.Metadata()
	if m.ID != promptHubsNativeID || m.Version != "1.0.1" || !m.DetachedPolling || !m.IdempotentCreate || m.RequiresPublicMediaURLs || m.Execution != "declarative" {
		t.Fatalf("unexpected metadata: %+v", m)
	}
	if err := ValidateImageParameters(m.ImageParameters); err != nil {
		t.Fatal(err)
	}
	return a
}

func promptHubsNativeRequest() GenerationRequest {
	return GenerationRequest{
		Capability: CapabilityImage, Model: "gpt-image-2.6-sunburst", Prompt: "保留主体，改为电影摄影风格",
		Extra: map[string]any{"idempotencyKey": "offline-task-1"},
	}
}

func TestPromptHubsNativeRequests(t *testing.T) {
	a := promptHubsNativeAdapter(t)
	for _, model := range []string{"gpt-image-2.6-sunburst", "gpt-image-2.6-flare"} {
		for _, quality := range []string{"low", "medium", "high", "xhigh", "max"} {
			for _, resolution := range []string{"1K", "2k", "4k"} {
				r := promptHubsNativeRequest()
				r.Model, r.AspectRatio, r.Resolution, r.Quality = model, "16:9", resolution, quality
				r.ImageParameters = map[string]any{"size": "16:9", "imageResolution": resolution, "quality": quality, "count": 1}
				spec, err := a.BuildCreate(context.Background(), RequestContext{Request: r})
				if err != nil {
					t.Fatalf("%s/%s/%s: %v", model, quality, resolution, err)
				}
				body := manifestTestBody(t, spec)
				if body["model"] != model || body["quality"] != quality || body["resolution"] != strings.ToLower(resolution) || body["size"] != "16:9" || body["n"] != float64(1) {
					t.Fatalf("wrong generation payload: %#v", body)
				}
				if spec.Method != "POST" || spec.Path != "/v1/images/generations" || !spec.OriginPath || spec.ContentType != "application/json" || len(spec.Files) != 0 || spec.Auth.Type != "bearer" || spec.Auth.Field != "apiKey" || spec.Headers["Prefer"] != "respond-async" || spec.Headers["Idempotency-Key"] != "offline-task-1" {
					t.Fatalf("wrong wire contract: %+v", spec)
				}
				for _, key := range []string{"image", "images", "mask", "idempotencyKey", "providerOptions", "output_compression"} {
					if _, exists := body[key]; exists {
						t.Fatalf("text request leaked %s: %#v", key, body)
					}
				}
			}
		}
	}
	for _, ratio := range []string{"auto", "1:1", "3:2", "2:3", "4:3", "3:4", "5:4", "4:5", "16:9", "9:16", "2:1", "1:2", "3:1", "1:3", "21:9", "9:21", "2048x2048"} {
		r := promptHubsNativeRequest()
		r.AspectRatio, r.Resolution, r.Quality = ratio, "auto", "auto"
		spec, err := a.BuildCreate(context.Background(), RequestContext{Request: r})
		if err != nil {
			t.Fatal(err)
		}
		body := manifestTestBody(t, spec)
		if body["size"] != ratio || body["resolution"] != nil || body["quality"] != nil {
			t.Fatalf("auto fields were sent: %#v", body)
		}
	}
}

func TestPromptHubsNativeReferencesAndFormats(t *testing.T) {
	a := promptHubsNativeAdapter(t)
	for _, format := range []string{"png", "jpeg", "webp", "gif", "svg"} {
		for _, count := range []int{0, 1, 3, 14} {
			r := promptHubsNativeRequest()
			r.ImageParameters = map[string]any{"outputFormat": format, "responseFormat": "b64_json"}
			for i := range count {
				r.Images = append(r.Images, MediaReference{URL: "https://cdn.example/ref.png", DataURL: "data:image/png;base64,cGl4ZWxz", Order: count - i})
			}
			spec, err := a.BuildCreate(context.Background(), RequestContext{Request: r})
			if err != nil {
				t.Fatal(err)
			}
			body := manifestTestBody(t, spec)
			if body["output_format"] != format || body["response_format"] != "b64_json" || len(spec.Files) != 0 || spec.Path != "/v1/images/generations" {
				t.Fatalf("wrong reference wire format: %#v", body)
			}
			if count == 0 && (body["image"] != nil || body["images"] != nil) || count == 1 && (body["image"] != "data:image/png;base64,cGl4ZWxz" || body["images"] != nil) {
				t.Fatalf("single/empty reference mapping: %#v", body)
			}
			if count > 1 && (body["image"] != nil || len(body["images"].([]any)) != count) {
				t.Fatalf("multi-reference mapping: %#v", body)
			}
		}
	}
	r := promptHubsNativeRequest()
	r.Images = []MediaReference{{URL: "https://cdn.example/second.png", Order: 2}, {DataURL: "data:image/png;base64,Zmlyc3Q=", Order: 1}}
	r.ImageParameters = map[string]any{"outputFormat": "webp", "transparentBackground": true}
	spec, err := a.BuildCreate(context.Background(), RequestContext{Request: r})
	if err != nil {
		t.Fatal(err)
	}
	body := manifestTestBody(t, spec)
	if body["background"] != "transparent" || !reflect.DeepEqual(body["images"], []any{"data:image/png;base64,Zmlyc3Q=", "https://cdn.example/second.png"}) {
		t.Fatalf("reference order or transparency lost: %#v", body)
	}
	// The output contract is also accepted by callers that do not use legacy fields.
	r = promptHubsNativeRequest()
	r.Output = OutputOptions{AspectRatio: "9:16", Resolution: "2K", Quality: "max", Count: 1, Format: "webp"}
	spec, err = a.BuildCreate(context.Background(), RequestContext{Request: r})
	if err != nil || manifestTestBody(t, spec)["resolution"] != "2k" || manifestTestBody(t, spec)["output_format"] != "webp" {
		t.Fatalf("output contract lost: %+v err=%v", spec, err)
	}
}

func TestPromptHubsNativeRejectsInvalidRequests(t *testing.T) {
	a := promptHubsNativeAdapter(t)
	cases := map[string]func(*GenerationRequest){
		"upscaled-model":     func(r *GenerationRequest) { r.Model += "1k2k4k" },
		"other-native-model": func(r *GenerationRequest) { r.Model = "gpt-image-2.5" },
		"empty-prompt":       func(r *GenerationRequest) { r.Prompt = "  \n " },
		"count":              func(r *GenerationRequest) { r.ImageCount = 2 },
		"output-count":       func(r *GenerationRequest) { r.Output.Count = 2 },
		"dynamic-count":      func(r *GenerationRequest) { r.ImageParameters = map[string]any{"count": 2} },
		"quality":            func(r *GenerationRequest) { r.Quality = "ultra" },
		"resolution":         func(r *GenerationRequest) { r.Resolution = "8k" },
		"ratio":              func(r *GenerationRequest) { r.AspectRatio = "8:1" },
		"pixel-conflict":     func(r *GenerationRequest) { r.AspectRatio, r.Resolution = "2048x2048", "1k" },
		"format":             func(r *GenerationRequest) { r.ImageParameters = map[string]any{"outputFormat": "avif"} },
		"transparent-jpeg": func(r *GenerationRequest) {
			r.ImageParameters = map[string]any{"outputFormat": "jpeg", "transparentBackground": true}
		},
		"transparent-svg": func(r *GenerationRequest) {
			r.ImageParameters = map[string]any{"outputFormat": "svg", "transparentBackground": true}
		},
		"return-format": func(r *GenerationRequest) {
			r.ProviderOptions = map[string]map[string]any{promptHubsNativeID: {"response_format": "bytes"}}
		},
		"mask": func(r *GenerationRequest) {
			r.Images = []MediaReference{{URL: "https://cdn.example/mask.png", Role: "MASK"}}
		},
		"missing-data": func(r *GenerationRequest) { r.Images = []MediaReference{{ID: "unreadable"}} },
		"bare-base64":  func(r *GenerationRequest) { r.Images = []MediaReference{{DataURL: "cGl4ZWxz"}} },
		"local-url":    func(r *GenerationRequest) { r.Images = []MediaReference{{URL: "file:///tmp/ref.png"}} },
		"too-many-references": func(r *GenerationRequest) {
			for range 15 {
				r.Images = append(r.Images, MediaReference{URL: "https://cdn.example/ref.png"})
			}
		},
		"audio":               func(r *GenerationRequest) { r.Audios = []MediaReference{{URL: "https://cdn.example/ref.mp3"}} },
		"missing-idempotency": func(r *GenerationRequest) { r.Extra = nil },
		"long-idempotency":    func(r *GenerationRequest) { r.Extra["idempotencyKey"] = strings.Repeat("x", 192) },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			r := promptHubsNativeRequest()
			mutate(&r)
			if _, err := a.BuildCreate(context.Background(), RequestContext{Request: r}); err == nil {
				t.Fatalf("unsupported request accepted: %+v", r)
			}
		})
	}
}

func TestPromptHubsNativeResponses(t *testing.T) {
	a := promptHubsNativeAdapter(t)
	for _, tc := range []struct {
		body    string
		want    Status
		message string
	}{
		{`{"task_id":"task-1","id":"other","status":"queued"}`, StatusPending, ""},
		{`{"id":"task-1","status":"submitted"}`, StatusPending, ""},
		{`{"id":"task-1","status":"processing"}`, StatusProcessing, ""},
		{`{"id":"task-1","status":"completed","data":[{"url":"https://cdn.example/result.png"}],"usage":{"images":1}}`, StatusSucceeded, ""},
		{`{"data":[{"url":"https://cdn.example/result.png"}]}`, StatusSucceeded, ""},
		{`{"id":"task-1","status":"failed","error_code":"blocked","error_message":"内容被拦截"}`, StatusFailed, "内容被拦截"},
		{`{"error":{"code":"invalid_api_key","message":"invalid key"}}`, StatusFailed, "invalid key"},
		{`{"status":"completed","data":[]}`, StatusFailed, "上游任务已结束但未返回图片。"},
		{`{"status":"completed","data":[{}]}`, StatusFailed, "上游任务已结束但未返回图片。"},
		{`{"status":"unknown"}`, StatusFailed, ""},
		{`{}`, StatusFailed, ""},
	} {
		created, err := a.ParseCreate(context.Background(), []byte(tc.body))
		if err != nil || created.Status != tc.want || created.Message != tc.message {
			t.Fatalf("create=%+v err=%v for %s", created, err, tc.body)
		}
		polled, err := a.ParsePoll(context.Background(), PollContext{TaskID: "task-1"}, []byte(tc.body))
		if err != nil || polled.TaskID != "task-1" || polled.Status != tc.want || polled.Message != tc.message {
			t.Fatalf("poll=%+v err=%v for %s", polled, err, tc.body)
		}
		if tc.want == StatusSucceeded && (polled.Result == nil || len(polled.Result.Images) != 1 || !polled.Result.Images[0].Ephemeral) {
			t.Fatalf("image result missing: %+v", polled)
		}
	}
	if _, err := a.ParseCreate(context.Background(), []byte("bad JSON")); err == nil {
		t.Fatal("invalid JSON was accepted")
	}
	// Resume receives no hydrated providerOptions: preserve inline format from file signatures.
	for _, tc := range []struct{ format, data string }{
		{"png", "\x89PNG\r\n\x1a\n" + strings.Repeat("\x00", 64)},
		{"jpeg", "\xff\xd8\xff" + strings.Repeat("\x00", 64)},
		{"webp", "RIFF\x20\x00\x00\x00WEBPVP8 " + strings.Repeat("\x00", 64)},
		{"gif", "GIF89a" + strings.Repeat("\x00", 64)},
		{"svg+xml", `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path d="M0 0h32v32z"/></svg>`},
	} {
		encoded := base64.StdEncoding.EncodeToString([]byte(tc.data))
		payload, _ := json.Marshal(map[string]any{"status": "completed", "data": []any{map[string]any{"b64_json": encoded}}})
		result, err := a.ParsePoll(context.Background(), PollContext{TaskID: "task-1", Request: promptHubsNativeRequest()}, payload)
		if err != nil || result.Result == nil || len(result.Result.Images) != 1 || result.Result.Images[0].DataURL != "data:image/"+tc.format+";base64,"+encoded {
			t.Fatalf("inline %s lost: %+v err=%v", tc.format, result, err)
		}
	}
}

func TestPromptHubsNativeMockLifecycle(t *testing.T) {
	a := promptHubsNativeAdapter(t)
	creates, polls := 0, 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.Method + " " + r.URL.Path {
		case "POST /v1/images/generations":
			creates++
			var body map[string]any
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body["image"] != "data:image/png;base64,cGl4ZWxz" || r.Header.Get("Prefer") != "respond-async" || r.Header.Get("Idempotency-Key") != "offline-task-1" {
				t.Errorf("wrong mock request: body=%v headers=%v err=%v", body, r.Header, err)
			}
			w.WriteHeader(http.StatusAccepted)
			_, _ = io.WriteString(w, `{"task_id":"task-1","status":"queued"}`)
		case "GET /v1/tasks/task-1":
			polls++
			_, _ = io.WriteString(w, `{"id":"task-1","status":"completed","data":[{"url":"https://cdn.example/final.png"}],"usage":{"images":1}}`)
		default:
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()
	send := func(spec RequestSpec) []byte {
		t.Helper()
		var reader io.Reader
		if spec.Body != nil {
			body, err := json.Marshal(spec.Body)
			if err != nil {
				t.Fatal(err)
			}
			reader = bytes.NewReader(body)
		}
		req, err := http.NewRequest(spec.Method, server.URL+spec.Path, reader)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", spec.ContentType)
		for key, value := range spec.Headers {
			req.Header.Set(key, value)
		}
		resp, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		body, err := io.ReadAll(resp.Body)
		if err != nil || resp.StatusCode < 200 || resp.StatusCode >= 300 {
			t.Fatalf("response=%s status=%d err=%v", body, resp.StatusCode, err)
		}
		return body
	}
	r := promptHubsNativeRequest()
	r.Images = []MediaReference{{DataURL: "data:image/png;base64,cGl4ZWxz"}}
	spec, err := a.BuildCreate(context.Background(), RequestContext{Request: r})
	if err != nil {
		t.Fatal(err)
	}
	created, err := a.ParseCreate(context.Background(), send(spec))
	if err != nil || created.TaskID != "task-1" || created.Status != StatusPending {
		t.Fatalf("created=%+v err=%v", created, err)
	}
	// A restored task builds only the poll request, with its original upstream ID.
	c := PollContext{TaskID: created.TaskID, Model: r.Model, Request: r}
	spec, err = a.BuildPoll(context.Background(), c)
	if err != nil {
		t.Fatal(err)
	}
	if spec.Method != "GET" || !spec.OriginPath || spec.Body != nil {
		t.Fatalf("poll=%+v", spec)
	}
	result, err := a.ParsePoll(context.Background(), c, send(spec))
	if err != nil || result.Status != StatusSucceeded || result.Result == nil || result.Result.Usage["images"] != float64(1) || creates != 1 || polls != 1 {
		t.Fatalf("result=%+v creates=%d polls=%d err=%v", result, creates, polls, err)
	}
}
