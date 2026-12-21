import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { scopedLocalStorage } from "@/lib/user-scope";

export type CreationModePreference = "text" | "image" | "video";

export type CreationImagePreferences = {
    imageParameters?: string;
    transparentBackground?: string;
    ratio?: string;
    quality?: string;
    imageResolution?: string;
    count?: string;
};

type CommonImagePreferences = Pick<CreationImagePreferences, "ratio" | "imageResolution" | "count">;

export type CreationImagePreferenceMap = {
    common: CommonImagePreferences;
    byModel: Record<string, CreationImagePreferences>;
};

export type CreationVideoPreferences = {
    ratio?: string;
    seconds?: string;
    videoQuality?: string;
};

export type CreationComposerPreferences = {
    mode?: CreationModePreference;
    image?: CreationImagePreferenceMap;
    video?: CreationVideoPreferences;
};

type CreationPreferencesStore = {
    hydrated: boolean;
    preferences: CreationComposerPreferences;
    rememberMode: (mode: CreationModePreference) => void;
    rememberImageSettings: (model: string, settings: CreationImagePreferences, initial?: CommonImagePreferences) => void;
    rememberVideoSettings: (settings: CreationVideoPreferences) => void;
};

export const CREATION_PREFERENCES_STORE_KEY = "open_ai_canvas:creation_preferences";

function nonEmptyString(value: unknown): value is string {
    return typeof value === "string" && Boolean(value.trim());
}

function commonImagePreferences(raw: CommonImagePreferences): CommonImagePreferences {
    return {
        ...(nonEmptyString(raw.ratio) ? { ratio: raw.ratio } : {}),
        ...(nonEmptyString(raw.imageResolution) ? { imageResolution: raw.imageResolution } : {}),
        ...(nonEmptyString(raw.count) ? { count: raw.count } : {}),
    };
}

function normalizeImagePreferences(value: unknown): CreationImagePreferenceMap | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const raw = value as Partial<CreationImagePreferenceMap> & CommonImagePreferences;
    // 旧单份偏好中的 model 只在部分编辑时写入，不能证明质量和扩展参数属于它。
    const common = commonImagePreferences(raw.common || raw);
    const byModel: Record<string, CreationImagePreferences> = {};
    for (const [model, settings] of Object.entries(raw.byModel || {})) {
        if (!nonEmptyString(model) || !settings || typeof settings !== "object" || Array.isArray(settings) || model === "__proto__") continue;
        byModel[model] = {
            ...commonImagePreferences(settings),
            ...(nonEmptyString(settings.quality) ? { quality: settings.quality } : {}),
            ...(nonEmptyString(settings.imageParameters) ? { imageParameters: settings.imageParameters } : {}),
            ...(nonEmptyString(settings.transparentBackground) ? { transparentBackground: settings.transparentBackground } : {}),
        };
    }
    return { common, byModel };
}

function normalizeVideoPreferences(value: unknown): CreationVideoPreferences | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const raw = value as Record<string, unknown>;
    const preferences = {
        ...(nonEmptyString(raw.ratio) ? { ratio: raw.ratio } : {}),
        ...(nonEmptyString(raw.seconds) ? { seconds: raw.seconds } : {}),
        ...(nonEmptyString(raw.videoQuality) ? { videoQuality: raw.videoQuality } : {}),
    };
    return Object.keys(preferences).length ? preferences : undefined;
}

export function normalizeCreationComposerPreferences(value: unknown): CreationComposerPreferences {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const raw = value as Record<string, unknown>;
    const image = normalizeImagePreferences(raw.image);
    const video = normalizeVideoPreferences(raw.video);
    return {
        ...(raw.mode === "text" || raw.mode === "image" || raw.mode === "video" ? { mode: raw.mode } : {}),
        ...(image ? { image } : {}),
        ...(video ? { video } : {}),
    };
}

export const useCreationPreferencesStore = create<CreationPreferencesStore>()(
    persist(
        (set) => ({
            hydrated: false,
            preferences: {},
            rememberMode: (mode) => set((state) => ({ preferences: { ...state.preferences, mode } })),
            rememberImageSettings: (model, settings, initial) => {
                if (!model.trim()) return;
                set(({ preferences }) => {
                    const image = preferences.image;
                    const previous = image?.byModel[model] ?? commonImagePreferences(initial ?? image?.common ?? {});
                    const next = { ...previous, ...settings };
                    return { preferences: { ...preferences, image: { common: commonImagePreferences(next), byModel: { ...image?.byModel, [model]: next } } } };
                });
            },
            rememberVideoSettings: (settings) => set((state) => ({ preferences: { ...state.preferences, video: { ...state.preferences.video, ...settings } } })),
        }),
        {
            name: CREATION_PREFERENCES_STORE_KEY,
            storage: createJSONStorage(() => scopedLocalStorage),
            partialize: (state) => ({ preferences: state.preferences }),
            merge: (persisted, current) => {
                const stored = (persisted || {}) as Partial<CreationPreferencesStore>;
                return { ...current, preferences: normalizeCreationComposerPreferences(stored.preferences) };
            },
            onRehydrateStorage: () => () => {
                useCreationPreferencesStore.setState({ hydrated: true });
            },
        },
    ),
);
