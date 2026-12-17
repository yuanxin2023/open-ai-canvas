import { create } from "zustand";
import { policeFilingQueryURL } from "@/lib/police-filing";
import { DEFAULT_CANVAS_APPEARANCE } from "@/lib/canvas/agent-appearance";
import { DEFAULT_UPDATE_ANNOUNCEMENT, normalizeUpdateAnnouncement } from "@/lib/update-announcement";

import type { PublicAppearance } from "@/services/api/appearance";
import { composeDocumentTitle } from "@/lib/document-title";
import { useDocumentTitleStore } from "@/stores/use-document-title-store";

export const DEFAULT_PUBLIC_APPEARANCE: PublicAppearance = {
    updates: DEFAULT_UPDATE_ANNOUNCEMENT,
    canvas: DEFAULT_CANVAS_APPEARANCE,
    schemaVersion: 14,
    brandName: "AI 创作工作台",
    brandSlug: "open-ai-canvas",
    authHeroTitle: "让一个故事，\n从文字走向银幕。",
    authHeroDescription: "",
    logoUrl: "/logo.svg",
    darkLogoUrl: "/logo.svg",
    logoFrameEnabled: true,
    authVideoUrl: "https://boss-shjd.biliapi.net/updream/aniforge/video/video_bbcb00bd-650d-4249-9346-5cd21fd2484c_m1hc-u0-1pu13x-3v1s.mp4",
    authVideoPosterUrl: "https://i0.hdslb.com/bfs/aitool/aniforge/image/02933f26-5f1b-49ff-a811-b7f95ee5e5b8_m1hc-u0-sau.jpg",
    authVideoAutoplay: true,
    composerGlowColor: "#B9DEFF",
    composerGlowEnabled: true,
    composerGlowIntensity: 100,
    composerGlowSize: 100,
    composerGlowPositionX: 50,
    composerGlowPositionY: 0,
    seoTitle: "AI 创作工作台",
    seoDescription: "面向 AI 影视与短剧创作的一体化工作台。",
    seoKeywords: "",
    footerCopyright: `© ${new Date().getFullYear()} AI 创作工作台. All rights reserved.`,
    icpFilingEnabled: false,
    icpFilingNumber: "",
    policeFilingEnabled: false,
    policeFilingNumber: "",
    logoConfigured: false,
    darkLogoConfigured: false,
    authVideoConfigured: false,
    authVideoPosterConfigured: false,
    configured: false,
    revision: "builtin",
};

type AppearanceStore = {
    appearance: PublicAppearance;
    resolved: boolean;
    setAppearance: (appearance: PublicAppearance) => void;
};

export const useAppearanceStore = create<AppearanceStore>((set) => ({
    appearance: DEFAULT_PUBLIC_APPEARANCE,
    resolved: false,
    setAppearance: (appearance) => set({ appearance, resolved: true }),
}));

/** 标签页标题 =（后台提醒）+ 页面名称 + 品牌；没有页面名称时用 SEO 标题。 */
function documentTitleFor(appearance: PublicAppearance) {
    const { pageTitle, attentionCount, attentionLabel } = useDocumentTitleStore.getState();
    return composeDocumentTitle({ pageTitle, brandName: appearance.brandName, seoTitle: appearance.seoTitle, attentionCount, attentionLabel });
}

// 页面名称或后台提醒变化时只改标题；外观解析前使用默认 SEO 标题。
useDocumentTitleStore.subscribe(() => {
    if (typeof document === "undefined" || !useAppearanceStore.getState().resolved) return;
    document.title = documentTitleFor(useAppearanceStore.getState().appearance);
});

export function normalizePublicAppearance(value?: Partial<PublicAppearance> | null): PublicAppearance {
    const brandName = String(value?.brandName || "").trim();
    const brandSlug = normalizeBrandSlug(value?.brandSlug);
    const authHeroTitle = normalizeAppearanceCopy(value?.authHeroTitle, DEFAULT_PUBLIC_APPEARANCE.authHeroTitle);
    const authHeroDescription = normalizeAppearanceCopy(value?.authHeroDescription, DEFAULT_PUBLIC_APPEARANCE.authHeroDescription, true);
    const customVideo = Boolean(value?.authVideoConfigured);
    const logoUrl = safeAppearanceURL(value?.logoUrl, DEFAULT_PUBLIC_APPEARANCE.logoUrl);
    const darkLogoUrl = safeAppearanceURL(value?.darkLogoUrl, logoUrl);
    const resolvedBrandName = brandName || DEFAULT_PUBLIC_APPEARANCE.brandName;
    const seoTitle = normalizeAppearanceCopy(value?.seoTitle, resolvedBrandName);
    const seoDescription = normalizeAppearanceCopy(value?.seoDescription, `${resolvedBrandName}，面向 AI 影视与短剧创作的工作台。`, true);
    const seoKeywords = normalizeAppearanceCopy(value?.seoKeywords, "", true);
    const footerCopyright = normalizeAppearanceCopy(value?.footerCopyright, `© ${new Date().getFullYear()} ${resolvedBrandName}. All rights reserved.`);
    const icpFilingNumber = normalizeAppearanceCopy(value?.icpFilingNumber, "", true);
    const policeFilingNumber = normalizeAppearanceCopy(value?.policeFilingNumber, "", true);
    return {
        ...DEFAULT_PUBLIC_APPEARANCE,
        ...value,
        schemaVersion: 14,
        canvas: { ...DEFAULT_CANVAS_APPEARANCE, ...value?.canvas },
        brandName: resolvedBrandName,
        brandSlug,
        authHeroTitle,
        authHeroDescription,
        logoUrl,
        darkLogoUrl,
        logoFrameEnabled: value?.logoFrameEnabled !== false,
        authVideoUrl: safeAppearanceURL(value?.authVideoUrl, DEFAULT_PUBLIC_APPEARANCE.authVideoUrl),
        authVideoPosterUrl: safeAppearanceURL(value?.authVideoPosterUrl, customVideo ? "" : DEFAULT_PUBLIC_APPEARANCE.authVideoPosterUrl),
        authVideoAutoplay: value?.authVideoAutoplay !== false,
        composerGlowColor: normalizeAppearanceHexColor(value?.composerGlowColor, DEFAULT_PUBLIC_APPEARANCE.composerGlowColor),
        composerGlowEnabled: value?.composerGlowEnabled !== false,
        composerGlowIntensity: normalizeAppearanceNumber(value?.composerGlowIntensity, DEFAULT_PUBLIC_APPEARANCE.composerGlowIntensity, 10, 100),
        composerGlowSize: normalizeAppearanceNumber(value?.composerGlowSize, DEFAULT_PUBLIC_APPEARANCE.composerGlowSize, 50, 180),
        composerGlowPositionX: normalizeAppearanceNumber(value?.composerGlowPositionX, DEFAULT_PUBLIC_APPEARANCE.composerGlowPositionX, 10, 90),
        composerGlowPositionY: normalizeAppearanceNumber(value?.composerGlowPositionY, DEFAULT_PUBLIC_APPEARANCE.composerGlowPositionY, -100, 100),
        seoTitle,
        seoDescription,
        seoKeywords,
        footerCopyright,
        icpFilingEnabled: Boolean(value?.icpFilingEnabled && icpFilingNumber),
        icpFilingNumber,
        policeFilingEnabled: Boolean(value?.policeFilingEnabled && policeFilingQueryURL(policeFilingNumber)),
        policeFilingNumber,
        logoConfigured: Boolean(value?.logoConfigured),
        darkLogoConfigured: Boolean(value?.darkLogoConfigured),
        authVideoConfigured: customVideo,
        authVideoPosterConfigured: Boolean(value?.authVideoPosterConfigured),
        configured: Boolean(value?.configured),
        revision: String(value?.revision || DEFAULT_PUBLIC_APPEARANCE.revision),
        updatedAt: typeof value?.updatedAt === "string" ? value.updatedAt : undefined,
    };
}

function normalizeAppearanceHexColor(value: unknown, fallback: string) {
    const candidate = String(value || "")
        .trim()
        .toUpperCase();
    return /^#[0-9A-F]{6}$/.test(candidate) ? candidate : fallback;
}

function normalizeAppearanceNumber(value: unknown, fallback: number, min: number, max: number) {
    const candidate = Number(value);
    return Number.isFinite(candidate) && candidate >= min && candidate <= max ? Math.round(candidate) : fallback;
}

function normalizeAppearanceCopy(value: unknown, fallback: string, allowEmpty = false) {
    if (typeof value !== "string") return fallback;
    const normalized = value.replace(/\r\n?/g, "\n").trim();
    return normalized || (allowEmpty ? "" : fallback);
}

export function commitPublicAppearance(value?: Partial<PublicAppearance> | null) {
    const appearance = normalizePublicAppearance(value);
    useAppearanceStore.getState().setAppearance(appearance);
    applyAppearanceMetadata(appearance);
    return appearance;
}

export function applyAppearanceMetadata(appearance: PublicAppearance, targetDocument: Document | undefined = typeof document === "undefined" ? undefined : document) {
    if (!targetDocument) return;
    targetDocument.title = documentTitleFor(appearance);
    setMeta(targetDocument, "name", "description", appearance.seoDescription);
    setMeta(targetDocument, "name", "keywords", appearance.seoKeywords);
    setMeta(targetDocument, "property", "og:title", appearance.seoTitle || appearance.brandName);
    setMeta(targetDocument, "property", "og:description", appearance.seoDescription);
    setMeta(targetDocument, "property", "og:site_name", appearance.brandName);
    setMeta(targetDocument, "property", "og:type", "website");
    setMeta(targetDocument, "name", "twitter:card", "summary");
    setMeta(targetDocument, "name", "twitter:title", appearance.seoTitle || appearance.brandName);
    setMeta(targetDocument, "name", "twitter:description", appearance.seoDescription);
    const dark = targetDocument.documentElement.classList.contains("dark");
    setMeta(targetDocument, "name", "theme-color", dark ? "#0a0a0a" : "#ffffff");
    let favicon = targetDocument.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!favicon) {
        favicon = targetDocument.createElement("link");
        favicon.rel = "icon";
        targetDocument.head.appendChild(favicon);
    }
    favicon.href = appearanceLogoURL(appearance, targetDocument.documentElement.classList.contains("dark") ? "dark" : "light");
    // 后台配置的 Logo 可能是 PNG / WebP / SVG，服务端写的 type、sizes 不再适用，
    // 留着会让浏览器按错误的格式声明挑图。图标本身已由服务端按外观渲染。
    favicon.removeAttribute("type");
    favicon.removeAttribute("sizes");

    const location = targetDocument.defaultView?.location;
    if (location && (location.protocol === "http:" || location.protocol === "https:")) {
        let canonical = targetDocument.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (!canonical) {
            canonical = targetDocument.createElement("link");
            canonical.rel = "canonical";
            targetDocument.head.appendChild(canonical);
        }
        canonical.href = `${location.origin}${location.pathname}`;
    }
}

function setMeta(targetDocument: Document, attribute: "name" | "property", key: string, content: string) {
    let element = targetDocument.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
    if (!content) {
        element?.remove();
        return;
    }
    if (!element) {
        element = targetDocument.createElement("meta");
        element.setAttribute(attribute, key);
        targetDocument.head.appendChild(element);
    }
    element.content = content;
}

export function appearanceLogoURL(appearance: PublicAppearance, theme: "light" | "dark") {
    return theme === "dark" ? appearance.darkLogoUrl || appearance.logoUrl : appearance.logoUrl || appearance.darkLogoUrl;
}

export function brandStudioLabel(appearance: PublicAppearance) {
    if (appearance.brandName === DEFAULT_PUBLIC_APPEARANCE.brandName && appearance.brandSlug === DEFAULT_PUBLIC_APPEARANCE.brandSlug) return "OPEN AI CANVAS";
    return appearance.brandSlug.replace(/-+/g, " ").toLocaleUpperCase();
}

function normalizeBrandSlug(value: unknown) {
    const candidate = String(value || "")
        .trim()
        .toLocaleLowerCase();
    return /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/.test(candidate) ? candidate : DEFAULT_PUBLIC_APPEARANCE.brandSlug;
}

function safeAppearanceURL(value: unknown, fallback: string) {
    const candidate = String(value || "").trim();
    if (!candidate) return fallback;
    if (candidate.startsWith("/") && !candidate.startsWith("//")) return candidate;
    try {
        const parsed = new URL(candidate);
        if (parsed.protocol === "https:") return parsed.toString();
    } catch {
        // Invalid or unsafe asset locations fall back to the bundled appearance.
    }
    return fallback;
}
