import { expect, test } from "bun:test";
import { projectImageParameters } from "../src/lib/image-parameters";
import { imageSettingIssues } from "../src/lib/media-settings";
import { defaultModelCapabilityConfig } from "../src/lib/model-capabilities";
import { modelQuoteRequest } from "../src/lib/model-pricing";
import { creationImageSettings, creationVideoConfig, creationVideoSettings } from "../src/pages/create/creation-generation-config";
import { normalizeCreationComposerPreferences } from "../src/stores/use-creation-preferences-store";
import { prepareBackendGenerationTask } from "../src/services/api/generation-task";
import { defaultConfig, type AiConfig } from "../src/stores/use-config-store";

const imageProfile = projectImageParameters(defaultModelCapabilityConfig().image!, [
    { name: "size", label: "画幅", type: "string", values: ["1:1", "9:16"], default: "1:1" },
    { name: "imageResolution", label: "分辨率", type: "string", values: ["1k", "2k"], default: "1k" },
    { name: "quality", label: "质量", type: "string", values: ["low", "high"], default: "low" },
    { name: "transparentBackground", label: "透明背景", type: "boolean", default: false },
    { name: "seed", label: "种子", type: "integer", default: 42 },
    { name: "raw", label: "原始模式", type: "boolean", default: true },
]);

test("旧图片偏好不根据残留的模型名猜测私有参数归属，只适配公共规格", () => {
    const image = { model: "a::same", ratio: "9:16", imageResolution: "2k", count: "4", quality: "high", transparentBackground: "true", imageParameters: '{"seed":0,"stylize":100}' };
    const saved = normalizeCreationComposerPreferences({ image }).image;
    expect(saved).toEqual({ common: { ratio: "9:16", imageResolution: "2k", count: "4" }, byModel: {} });
    const restored = creationImageSettings(imageProfile, undefined, saved, image.model, "create");
    expect(restored).toMatchObject({ size: "9:16", imageResolution: "2k", count: "4", quality: "low", transparentBackground: "false" });
    expect(JSON.parse(restored.imageParameters)).toEqual({ seed: 42, raw: true });
    const incompatible = normalizeCreationComposerPreferences({ image: { ...image, ratio: "3:2", imageResolution: "8k" } }).image;
    expect(creationImageSettings(imageProfile, undefined, incompatible, "b::same", "create")).toMatchObject({ size: "1:1", imageResolution: "1k", count: "4" });
});

test("刷新后同名模型按渠道恢复质量和扩展参数，工作台只读取通用规格", () => {
    const byModel = {
        "a::same": { ratio: "1:1", quality: "high", imageParameters: '{"seed":0,"raw":false}', transparentBackground: "true" },
        "b::same": { ratio: "9:16", imageParameters: '{"seed":17}' },
    };
    const saved = normalizeCreationComposerPreferences(JSON.parse(JSON.stringify({ image: { common: { ratio: "9:16" }, byModel } }))).image;
    const read = (model: string, surface: "create" | "workbench" = "create") => creationImageSettings(imageProfile, undefined, saved, model, surface);
    expect(JSON.parse(read("b::same").imageParameters)).toEqual({ seed: 17, raw: true });
    expect(JSON.parse(read("c::same").imageParameters)).toEqual({ seed: 42, raw: true });
    expect(read("a::same", "workbench")).toMatchObject({ size: "1:1", quality: "high", transparentBackground: "false" });
    expect(JSON.parse(read("a::same", "workbench").imageParameters)).toEqual({ seed: 42, raw: true });
    expect(read("a::same")).toMatchObject({ size: "1:1", quality: "high", transparentBackground: "true" });
    expect(JSON.parse(read("a::same").imageParameters)).toEqual({ seed: 0, raw: false });
});

test.each([
    ["{", "imageParameters"],
    ['{"removed":false}', "removed"],
    ['{"seed":"0"}', "seed"],
])("当前模型自己的无效扩展 %s 仍须拦截", (imageParameters, field) => {
    const saved = normalizeCreationComposerPreferences({ image: { byModel: { "a::same": { imageParameters } } } }).image;
    const restored = creationImageSettings(imageProfile, undefined, saved, "a::same", "create");
    expect(imageSettingIssues(imageProfile, restored).map((issue) => issue.field)).toContain(field);
    expect(imageSettingIssues(imageProfile, creationImageSettings(imageProfile, undefined, saved, "b::same", "create"))).toEqual([]);
});

function videoConfig(generateAudio: { supported: boolean; default: boolean }): AiConfig {
    const capabilityConfig = defaultModelCapabilityConfig();
    capabilityConfig.video!.generateAudio = generateAudio;
    capabilityConfig.video!.watermark = { supported: false, default: false };
    return {
        ...defaultConfig,
        model: "gravity::minimax-h3-a",
        videoModel: "gravity::minimax-h3-a",
        videoGenerateAudio: "true",
        videoWatermark: "true",
        channels: [
            {
                id: "gravity",
                name: "万有引力",
                baseUrl: "/api",
                apiKey: "",
                apiFormat: "openai",
                scope: "system",
                models: ["minimax-h3-a"],
                modelCosts: [{ model: "minimax-h3-a", capability: "video", billingMode: "per_second", unitPriceMicrocredits: 1, capabilityConfig }],
            },
        ],
    };
}

test("视频任务在准备素材前校验参考视频段数和总时长", async () => {
    const config = videoConfig({ supported: false, default: false });
    const profile = config.channels[0].modelCosts![0].capabilityConfig!.video!;
    profile.references.maxVideos = 2;
    profile.references.maxTotalVideoDurationSeconds = 15;
    const prepare = (durations: number[]) =>
        prepareBackendGenerationTask({
            mode: "video",
            prompt: "根据参考视频生成",
            config,
            referenceVideos: durations.map((durationMs, index) => ({ id: String(index), name: `clip-${index}.mp4`, type: "video/mp4", url: `https://example.com/clip-${index}.mp4`, durationMs })),
        });

    await expect(prepare([7000, 8000])).resolves.toMatchObject({ input: { referenceVideos: [{ durationMs: 7000 }, { durationMs: 8000 }] } });
    await expect(prepare([8064, 8064])).rejects.toThrow("参考视频总时长不能超过 15 秒");
    await expect(prepare([15000])).resolves.toMatchObject({ input: { referenceVideos: [{ durationMs: 15000 }] } });
    await expect(prepare([16021])).rejects.toThrow("参考视频总时长不能超过 15 秒");
    await expect(prepare([3000, 3000, 3000])).rejects.toThrow("参考视频最多支持 2 段");
    profile.references.maxTotalVideoDurationSeconds = 0;
    await expect(prepare([8064, 8064])).resolves.toMatchObject({ input: { referenceVideos: [{ durationMs: 8064 }, { durationMs: 8064 }] } });
});

test("视频任务独立校验参考音频的段数和总时长", async () => {
    const config = videoConfig({ supported: false, default: false });
    const profile = config.channels[0].modelCosts![0].capabilityConfig!.video!;
    Object.assign(profile.references, { maxVideos: 1, maxTotalVideoDurationSeconds: 15, maxAudios: 2, maxTotalAudioDurationSeconds: 15 });
    const prepare = (durations: number[]) =>
        prepareBackendGenerationTask({
            mode: "video",
            prompt: "根据参考视频和声音生成",
            config,
            referenceVideos: [{ id: "video", name: "video.mp4", type: "video/mp4", url: "https://example.com/video.mp4", durationMs: 15000 }],
            referenceAudios: durations.map((durationMs, index) => ({ id: String(index), name: `audio-${index}.wav`, type: "audio/wav", url: `https://example.com/audio-${index}.wav`, durationMs })),
        });

    await expect(prepare([7000, 8000])).resolves.toMatchObject({ input: { referenceAudios: [{ durationMs: 7000 }, { durationMs: 8000 }] } });
    await expect(prepare([8064, 8064])).rejects.toThrow("参考音频总时长不能超过 15 秒");
    await expect(prepare([3000, 3000, 3000])).rejects.toThrow("参考音频最多支持 2 段");
});

test("创作台自动关闭不适用音轨与水印，报价、提交与重试一致省略", async () => {
    const config = videoConfig({ supported: false, default: false });
    const requestConfig = creationVideoConfig(config, config.videoModel, { ratio: "16:9", seconds: "6", videoQuality: "480" });
    const quote = modelQuoteRequest(requestConfig, requestConfig.model, "video");
    expect(quote).toBeDefined();
    expect(quote?.intent.options).not.toHaveProperty("videoGenerateAudio");
    expect(quote?.intent.options).not.toHaveProperty("videoWatermark");
    expect(requestConfig.videoGenerateAudio).toBe("false");
    expect(requestConfig.videoWatermark).toBe("false");

    for (const retryOf of [undefined, "failed-task"]) {
        const task = await prepareBackendGenerationTask({ mode: "video", prompt: "小猫在流泪", config: requestConfig, retryOf });
        expect(task.input.config).toMatchObject({ videoGenerateAudio: undefined, videoWatermark: undefined });
    }
    expect(config.videoGenerateAudio).toBe("true");
    expect(config.videoWatermark).toBe("true");
});

test.each([false, true])("创作台支持同步音频时保留已有开关，不被默认值 %s 覆盖", (audioDefault) => {
    const config = videoConfig({ supported: true, default: audioDefault });
    config.videoGenerateAudio = String(!audioDefault);
    config.videoWatermark = "false";
    const requestConfig = creationVideoConfig(config, config.videoModel, { ratio: "16:9", seconds: "6", videoQuality: "480" });
    expect(requestConfig.videoGenerateAudio).toBe(String(!audioDefault));
    expect(modelQuoteRequest(requestConfig, requestConfig.model, "video")?.intent.options?.videoGenerateAudio).toBe(!audioDefault);
});

for (const protocol of ["newapi", "openai-video", "newapi-channel-2", "volcengine-ark-video"]) {
    for (const protocolSource of ["model", "channel"]) {
        test(`创作页旧消息 auto 经偏好重开、模型切换、报价和提交在 ${protocolSource}/${protocol} 下保持一致`, async () => {
            const config = videoConfig({ supported: false, default: false });
            const channel = config.channels[0];
            const cost = channel.modelCosts![0];
            channel.interfaceType = protocolSource === "channel" ? protocol : "minimax-video";
            if (protocolSource === "model") cost.protocol = protocol;
            cost.capabilityConfig!.video!.resolutions = ["720p", "1080p"];
            cost.capabilityConfig!.video!.defaultResolution = "1080p";
            // 模拟切换/恢复到目标模型：全局旧选择不能代替传入模型的协议。
            const target = config.videoModel;
            config.model = "other::previous";
            const oldMessageSettings = { ratio: "16:9", seconds: "6", videoQuality: "auto", quality: "auto", count: "1" };
            const saved = normalizeCreationComposerPreferences(JSON.parse(JSON.stringify({ video: oldMessageSettings }))).video;
            const restored = creationVideoSettings(config, target, saved);
            const expected = protocol === "volcengine-ark-video" ? "1080" : "auto";
            expect(restored).toMatchObject({ ratio: "16:9", seconds: "6", videoQuality: expected });
            expect(creationVideoSettings(config, target, restored)).toEqual(restored);
            // 直接使用旧消息提交与先恢复偏好再提交，必须落到同一结果。
            const direct = creationVideoConfig(config, target, oldMessageSettings);
            const requestConfig = creationVideoConfig(config, target, restored);
            expect(direct).toEqual(requestConfig);
            expect(requestConfig.vquality).toBe(expected);
            const requirements = { capability: "video" as const, options: { size: oldMessageSettings.ratio, videoSeconds: Number(oldMessageSettings.seconds), vquality: oldMessageSettings.videoQuality } };
            const quote = modelQuoteRequest(requestConfig, target, "video", requirements)!;
            expect(quote).toBeDefined();
            for (const retryOf of [undefined, "failed-video"]) {
                const task = await prepareBackendGenerationTask({ mode: "video", prompt: "历史视频提示词", config: requestConfig, retryOf });
                expect(task.input.config.interfaceType).toBe(protocol);
                expect(task.input.config.vquality).toBe(quote.intent.options?.vquality);
                expect(task.input.config.vquality).toBe(protocol === "volcengine-ark-video" ? "1080p" : "auto");
                expect(task.input.config.videoSeconds).toBe(String(quote.intent.options?.videoSeconds));
                expect(task.input.config.size).toBe(quote.intent.options?.size);
            }
            // auto 与真正缺省分开：未保存分辨率时仍采用目标模型默认。
            expect(creationVideoSettings(config, target, { ratio: "16:9", seconds: "6" }).videoQuality).toBe("1080");
            expect(oldMessageSettings.videoQuality).toBe("auto");
        });
    }
}
