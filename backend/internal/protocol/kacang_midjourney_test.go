package protocol

import (
	"context"
	"fmt"
	"strings"
	"testing"
)

func kacangAdapter(t *testing.T, provider string) Adapter {
	t.Helper()
	return officialPackageAdapter(t, "kacang-midjourney.yingce-plugin", provider)
}

func TestKacangMidjourneyRouteDefaultsAndReferenceOrder(t *testing.T) {
	for _, tc := range []struct{ provider, model, path, ratio string }{
		{"kacang-midjourney-special", "Midjourney v8.2-特惠", "/v1/images/generations", "16:9"},
		{"kacang-midjourney-v7", "Midjourney v7-特惠", "/v1/images/generations", "16:9"},
		{"kacang-midjourney", "mj-v8.2", "/v1/midjourney/generations", "9:16"},
		{"kacang-midjourney", "Midjourney v8.2 高速", "/v1/midjourney/generations", "9:16"},
	} {
		request := GenerationRequest{Model: tc.model, Prompt: "生成一张氛围感美女照片", Quality: "1k", Resolution: "4k"}
		adapter := kacangAdapter(t, tc.provider)
		spec, err := adapter.BuildCreate(context.Background(), RequestContext{Request: request})
		if err != nil {
			t.Fatal(err)
		}
		body := manifestTestBody(t, spec)
		if spec.Path != tc.path || body["size"] != tc.ratio || body["n"] != float64(1) || body["prompt"] != request.Prompt {
			t.Fatalf("%s request = %#v", tc.model, body)
		}
		for _, key := range []string{"images", "resolution", "response_format", "async", "background", "output_format"} {
			if _, exists := body[key]; exists {
				t.Fatalf("unsupported %s emitted: %#v", key, body)
			}
		}
		if tc.model == "mj-v8.2" {
			if body["quality"] != "1" || body["stylize"] != float64(100) || body["chaos"] != float64(0) || body["raw"] != false || body["hd"] != false {
				t.Fatalf("stable defaults = %#v", body)
			}
		} else if _, exists := body["quality"]; exists {
			t.Fatalf("unsupported quality emitted: %#v", body)
		}
		if tc.provider != "kacang-midjourney" {
			continue
		}
		request.Images = []MediaReference{{URL: "https://example.com/b.png", Order: 2}, {URL: "https://example.com/a.png", Order: 1}}
		spec, err = adapter.BuildCreate(context.Background(), RequestContext{Request: request})
		if err != nil {
			t.Fatal(err)
		}
		urls := manifestTestBody(t, spec)["images"].([]any)
		if len(urls) != 2 || urls[0] != "https://example.com/a.png" {
			t.Fatalf("ordered references = %#v", urls)
		}
		poll, err := adapter.BuildPoll(context.Background(), PollContext{Request: request, TaskID: "task-42"})
		if err != nil || poll.Path != "/v1/tasks/task-42" {
			t.Fatalf("poll = %#v, error=%v", poll, err)
		}
	}
}

func TestKacangMidjourneyQualityJSONString(t *testing.T) {
	adapter := kacangAdapter(t, "kacang-midjourney")
	for _, tc := range []struct {
		quality any
		want    string
	}{
		{0.25, "0.25"},
		{0.5, "0.5"},
		{1, "1"},
		{2, "2"},
		{"0.25", "0.25"},
		{"1", "1"},
		{"1.0", "1"},
	} {
		spec, err := adapter.BuildCreate(context.Background(), RequestContext{Request: GenerationRequest{
			Model: "mj-v8.2", Prompt: "portrait",
			ProviderOptions: map[string]map[string]any{"kacang-midjourney": {"quality": tc.quality}},
		}})
		if err != nil {
			t.Fatal(err)
		}
		if got := manifestTestBody(t, spec)["quality"]; got != tc.want {
			t.Fatalf("quality input %#v encoded as %#v, want JSON string %q", tc.quality, got, tc.want)
		}
	}
}

func TestKacangMidjourneyRejectsWrongRouteAndUnsupportedInputs(t *testing.T) {
	for _, tc := range []struct {
		name, provider string
		request        GenerationRequest
	}{
		{"wrong supplier", "kacang-midjourney", GenerationRequest{Model: "midjourney-1k", Prompt: "portrait"}},
		{"wrong class", "kacang-midjourney-special", GenerationRequest{Model: "mj-v8.2", Prompt: "portrait"}},
		{"blank prompt", "kacang-midjourney", GenerationRequest{Model: "mj-v8.2", Prompt: " "}},
		{"multiple submits", "kacang-midjourney", GenerationRequest{Model: "mj-v8.2", Prompt: "portrait", ImageCount: 4}},
		{"special auto", "kacang-midjourney-special", GenerationRequest{Model: "Midjourney v8.2-特惠", Prompt: "portrait", AspectRatio: "auto"}},
		{"pixel size", "kacang-midjourney", GenerationRequest{Model: "mj-v8.2", Prompt: "portrait", AspectRatio: "1024x1024"}},
		{"two special references", "kacang-midjourney-special", GenerationRequest{Model: "Midjourney v8.2-特惠", Prompt: "portrait", Images: []MediaReference{{URL: "https://example.com/a.png"}, {URL: "https://example.com/b.png"}}}},
		{"mask", "kacang-midjourney", GenerationRequest{Model: "mj-v8.2", Prompt: "portrait", Images: []MediaReference{{URL: "https://example.com/mask.png", Role: "mask"}}}},
		{"numeric quality range", "kacang-midjourney", GenerationRequest{Model: "mj-v8.2", Prompt: "portrait", ProviderOptions: map[string]map[string]any{"kacang-midjourney": {"quality": 3}}}},
		{"stylize range", "kacang-midjourney", GenerationRequest{Model: "mj-v8.2", Prompt: "portrait", ProviderOptions: map[string]map[string]any{"kacang-midjourney": {"stylize": 1001}}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := kacangAdapter(t, tc.provider).BuildCreate(context.Background(), RequestContext{Request: tc.request}); err == nil {
				t.Fatal("invalid request accepted")
			}
		})
	}
}

func TestKacangMidjourneyPendingFailureAndAllPictures(t *testing.T) {
	adapter := kacangAdapter(t, "kacang-midjourney")
	pending, err := adapter.ParseCreate(context.Background(), []byte(`{"data":{"task_id":"task-42","status":"submitted"}}`))
	if err != nil || pending.TaskID != "task-42" || pending.Status != StatusPending || pending.Result != nil {
		t.Fatalf("accepted task = %#v, %v", pending, err)
	}
	for _, payload := range []string{
		`{"data":{"status":"completed","result":{"data":{"image_urls":["https://example.com/1.png","https://example.com/2.png","https://example.com/3.png","https://example.com/4.png"],"grid_image_url":"https://example.com/grid.png"}}}}`,
		`{"status":"completed","result":{"data":{"image_urls":["https://example.com/1.png","https://example.com/2.png","https://example.com/3.png","https://example.com/4.png","https://example.com/grid.png"],"grid_image_url":"https://example.com/grid.png"}}}`,
	} {
		result, err := adapter.ParsePoll(context.Background(), PollContext{TaskID: "task-42"}, []byte(payload))
		if err != nil || result.TaskID != "task-42" || result.Status != StatusSucceeded || result.Result == nil || len(result.Result.Images) != 5 {
			t.Fatalf("all images = %#v, %v", result, err)
		}
		for _, image := range result.Result.Images {
			if !image.Ephemeral {
				t.Fatal("temporary result was not marked for persistence")
			}
		}
	}
	failure, err := adapter.ParsePoll(context.Background(), PollContext{TaskID: "task-42"}, []byte(`{"data":{"status":"failed","error_code":"task_failed","error_message":"upstream failed"}}`))
	if err != nil || failure.Status != StatusFailed || failure.Message != "upstream failed" {
		t.Fatalf("failure = %#v, %v", failure, err)
	}
	empty, err := adapter.ParsePoll(context.Background(), PollContext{TaskID: "task-42"}, []byte(`{"data":{"status":"completed","result":{"data":{}}}}`))
	if err != nil || empty.Result != nil {
		t.Fatalf("empty output = %#v, %v", empty, err)
	}
	special, err := kacangAdapter(t, "kacang-midjourney-special").ParseCreate(context.Background(), []byte(`{"data":[{"url":"https://example.com/1.png"}]}`))
	if err != nil || special.Status != StatusSucceeded || special.Result == nil || len(special.Result.Images) != 1 {
		t.Fatalf("special = %#v, %v", special, err)
	}
}

func TestKacangMidjourneyActualResponseEnvelopes(t *testing.T) {
	a := kacangAdapter(t, "kacang-midjourney")
	wrap := []struct {
		name string
		body string
	}{
		{"documented", `{"data":%s}`},
		{"actual array", `{"code":200,"data":[%s]}`},
		{"root", `%s`},
	}
	for _, envelope := range wrap {
		t.Run(envelope.name, func(t *testing.T) {
			pending, err := a.ParseCreate(context.Background(), []byte(fmt.Sprintf(envelope.body, `{"task_id":"task-actual","status":"submitted"}`)))
			if err != nil || pending.TaskID != "task-actual" || pending.Status != StatusPending || pending.Result != nil {
				t.Fatalf("submission = %#v, %v", pending, err)
			}
			poll, err := a.BuildPoll(context.Background(), PollContext{TaskID: pending.TaskID})
			if err != nil || poll.Method != "GET" || poll.Path != "/v1/tasks/task-actual" {
				t.Fatalf("poll = %#v, %v", poll, err)
			}
			for _, status := range []string{"queued", "processing"} {
				result, err := a.ParsePoll(context.Background(), PollContext{TaskID: pending.TaskID}, []byte(fmt.Sprintf(envelope.body, `{"status":"`+status+`"}`)))
				if err != nil || result.Status == StatusSucceeded || result.Status == StatusFailed || result.TaskID != pending.TaskID || result.Result != nil {
					t.Fatalf("in progress = %#v, %v", result, err)
				}
			}
			for _, grid := range []string{"", `,"grid_image_url":"https://example.com/grid.png"`, `,"grid_image_url":"https://example.com/1.png"`} {
				completed := `{"status":"completed","result":{"data":{"image_urls":["https://example.com/1.png","https://example.com/2.png","https://example.com/3.png","https://example.com/4.png"]` + grid + `}}}`
				result, err := a.ParsePoll(context.Background(), PollContext{TaskID: pending.TaskID}, []byte(fmt.Sprintf(envelope.body, completed)))
				want := 4
				if strings.Contains(grid, "/grid.png") {
					want = 5
				}
				if err != nil || result.Status != StatusSucceeded || result.Result == nil || len(result.Result.Images) != want || result.TaskID != pending.TaskID {
					t.Fatalf("completed = %#v, %v; want %d images", result, err, want)
				}
			}
			failed, err := a.ParsePoll(context.Background(), PollContext{TaskID: pending.TaskID}, []byte(fmt.Sprintf(envelope.body, `{"status":"failed","error_code":"task_failed","error_message":"upstream failed"}`)))
			if err != nil || failed.Status != StatusFailed || failed.Message != "upstream failed" {
				t.Fatalf("failed = %#v, %v", failed, err)
			}
		})
	}
	for _, body := range []string{
		`{"code":400,"msg":"bad request"}`,
		`{"code":500,"msg":"bad request","data":[{"status":"submitted","task_id":"task-actual"}]}`,
	} {
		result, err := a.ParseCreate(context.Background(), []byte(body))
		if err != nil || result.Status != StatusFailed || result.Message != "bad request" {
			t.Fatalf("business failure = %#v, %v", result, err)
		}
	}
	for _, body := range []string{`{"code":200,"data":[]}`, `{"data":{"status":"completed","result":{"data":{}}}}`} {
		result, err := a.ParseCreate(context.Background(), []byte(body))
		if err != nil || result.Result != nil {
			t.Fatalf("empty response fabricated a result = %#v, %v", result, err)
		}
	}
}

func TestKacangMidjourneyPromptLength(t *testing.T) {
	a := kacangAdapter(t, "kacang-midjourney")
	for _, prompt := range []string{"a", strings.Repeat("a", 1023), strings.Repeat("画", 1023)} {
		if _, err := a.BuildCreate(context.Background(), RequestContext{Request: GenerationRequest{Model: "mj-v8.2", Prompt: prompt}}); err != nil {
			t.Fatalf("valid %d-character prompt rejected: %v", len([]rune(prompt)), err)
		}
	}
	for _, prompt := range []string{strings.Repeat("a", 1024), strings.Repeat("画", 1024), strings.Repeat(" ", 1023) + "a"} {
		if _, err := a.BuildCreate(context.Background(), RequestContext{Request: GenerationRequest{Model: "mj-v8.2", Prompt: prompt}}); err == nil {
			t.Fatal("oversized prompt accepted")
		}
	}
}
