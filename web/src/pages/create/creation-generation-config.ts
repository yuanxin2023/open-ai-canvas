import { modelCapabilityConfigFor, type ImageCapabilityConfig } from "@/lib/model-capabilities";
import { preserveImageSettings, preserveVideoSettings as normalizeVideoValue } from "@/lib/media-settings";
import type { ModelProtocol } from "@/lib/model-protocols";
import type { CreationImagePreferenceMap, CreationImagePreferences } from "@/stores/use-creation-preferences-store";
import { resolveModelVideoBooleanOptions } from "@/lib/model-selection";
import { resolveModelRequestConfig, type AiConfig } from "@/stores/use-config-store";
import type { CreationSettings } from "./creation-types";

type VideoSettings = Pick<CreationSettings, "ratio" | "seconds" | "videoQuality">;

export function creationImageSettings(profile: ImageCapabilityConfig, protocol: ModelProtocol | undefined, preferences: CreationImagePreferenceMap | undefined, model: string, surface: "create" | "workbench") {
    const saved: CreationImagePreferences | undefined = preferences?.byModel[model] ?? preferences?.common;
    // 工作台只提供通用规格，不能把创作页的私有控件带入工作台报价和任务。
    const normalized = preserveImageSettings(
        profile,
        {
            size: saved?.ratio,
            quality: saved?.quality,
            imageResolution: saved?.imageResolution,
            imageParameters: surface === "create" ? saved?.imageParameters : undefined,
            transparentBackground: (surface === "create" ? saved?.transparentBackground : undefined) ?? String(profile.transparentBackground.default),
        },
        protocol,
    );
    return {
        size: normalized.size,
        quality: normalized.quality,
        imageResolution: normalized.imageResolution ?? "",
        imageParameters: normalized.imageParameters ?? "{}",
        transparentBackground: normalized.transparentBackground,
        // 批量张数由各入口按账号和拆单规则限制，不受单次 maxOutputs 限制。
        count: saved?.count,
    };
}

// 偏好/旧消息恢复与最终提交共用目标协议，auto 的省略语义不能在恢复时丢失。
export function creationVideoSettings(config: AiConfig, model: string, settings: Partial<VideoSettings> = {}): VideoSettings {
    const profile = modelCapabilityConfigFor(config, model).video!;
    const normalized = normalizeVideoValue(profile, { ratio: settings.ratio, seconds: settings.seconds, resolution: settings.videoQuality }, resolveModelRequestConfig(config, model).interfaceType);
    return { ratio: normalized.ratio, seconds: normalized.seconds, videoQuality: normalized.resolution.replace(/p$/i, "") };
}

// 报价与提交共用目标模型适配结果，兼容的已有音轨设置继续保留。
export function creationVideoConfig(config: AiConfig, model: string, settings: VideoSettings): AiConfig {
    const normalized = creationVideoSettings(config, model, settings);
    return {
        ...config,
        model,
        videoModel: model,
        size: normalized.ratio,
        videoSeconds: normalized.seconds,
        vquality: normalized.videoQuality,
        ...resolveModelVideoBooleanOptions(config, model, {
            videoGenerateAudio: config.videoGenerateAudio,
            videoWatermark: config.videoWatermark,
        }),
    };
}
