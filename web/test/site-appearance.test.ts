import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SiteComplianceFooter } from "../src/components/layout/site-compliance-footer";
import { policeFilingQueryURL } from "../src/lib/police-filing";
import { applyAppearanceMetadata, normalizePublicAppearance, useAppearanceStore } from "../src/stores/use-appearance-store";

describe("site appearance", () => {
    test.each(["workspace", "auth", "default"] as const)("%s footer displays official police icon and a fixed query link independently of ICP", (variant) => {
        const snapshot = useAppearanceStore.getInitialState();
        const previous = snapshot.appearance;
        try {
            for (const icpEnabled of [true, false]) {
                for (const policeEnabled of [true, false]) {
                    snapshot.appearance = normalizePublicAppearance({
                        icpFilingEnabled: icpEnabled,
                        icpFilingNumber: "豫ICP备2026000000号",
                        policeFilingEnabled: policeEnabled,
                        policeFilingNumber: "豫公网安备 41010202000001号",
                    });
                    const markup = renderToStaticMarkup(createElement(SiteComplianceFooter, { variant }));
                    expect(markup.includes('href="https://beian.miit.gov.cn/"')).toBe(icpEnabled);
                    expect(markup.includes('href="https://beian.mps.gov.cn/#/query/webSearch?code=41010202000001"')).toBe(policeEnabled);
                    expect(markup.includes('src="/police-filing.png"')).toBe(policeEnabled);
                    if (policeEnabled) {
                        expect(markup.indexOf('<img class="site-compliance-police-icon"')).toBeLessThan(markup.indexOf("<span>豫公网安备"));
                        expect(markup).toContain('target="_blank" rel="noopener noreferrer"');
                    }
                    expect(snapshot.appearance.policeFilingNumber).toBe("豫公网安备 41010202000001号");
                }
            }
        } finally {
            snapshot.appearance = previous;
        }
    });

    test.each(["", "41010202000001", "豫公网安备4101020200000号", "豫公网安备410102020000011号", "豫ICP备2026000000号", "https://example.com/41010202000001", "豫公网安备41010202000001号?redirect=evil"])("invalid police filing is hidden: %s", (number) => {
        expect(policeFilingQueryURL(number)).toBeNull();
        expect(normalizePublicAppearance({ policeFilingEnabled: true, policeFilingNumber: number }).policeFilingEnabled).toBe(false);
    });

    test("police filing defaults and normalization", () => {
        expect(normalizePublicAppearance({})).toMatchObject({ policeFilingEnabled: false, policeFilingNumber: "" });
        expect(normalizePublicAppearance({ policeFilingEnabled: true, policeFilingNumber: "  豫公网安备  41010202000001号  " })).toMatchObject({ policeFilingEnabled: true, policeFilingNumber: "豫公网安备  41010202000001号" });
        expect(policeFilingQueryURL("豫公网安备41010202000001号")).toBe("https://beian.mps.gov.cn/#/query/webSearch?code=41010202000001");
    });

    test.each([
        { enabled: true, number: "蜀ICP备2026000000号-1", visible: true },
        { enabled: false, number: "蜀ICP备2026000000号-1", visible: false },
        { enabled: true, number: "", visible: false },
    ])("workspace footer renders copyright and conditional filing: %j", ({ enabled, number, visible }) => {
        // Server rendering reads Zustand's initial snapshot rather than its live state.
        const snapshot = useAppearanceStore.getInitialState();
        const previousAppearance = snapshot.appearance;
        snapshot.appearance = normalizePublicAppearance({
            footerCopyright: "© 2026 HIMA Studio. All rights reserved.",
            icpFilingEnabled: enabled,
            icpFilingNumber: number,
        });
        try {
            const markup = renderToStaticMarkup(createElement(SiteComplianceFooter, { variant: "workspace" }));
            expect(markup).toContain("© 2026 HIMA Studio. All rights reserved.");
            expect(markup).toContain("site-compliance-footer is-workspace");
            if (visible) {
                expect(markup).toContain(number);
                expect(markup).toContain('href="https://beian.miit.gov.cn/"');
                expect(markup).toContain('target="_blank"');
                expect(markup).toContain('rel="noopener noreferrer"');
            } else {
                expect(markup).not.toContain("<a ");
            }
        } finally {
            snapshot.appearance = previousAppearance;
        }
    });

    test("custom site metadata, footer, and filing survive normalization", () => {
        const appearance = normalizePublicAppearance({
            brandName: "HIMA Studio",
            brandSlug: "hima-studio",
            seoTitle: "HIMA Studio - AI 影视工作台",
            seoDescription: "面向 AI 影视与短剧生产的一体化创作工作台。",
            seoKeywords: "AI 影视,短剧,画布",
            footerCopyright: "© 2026 HIMA Studio. All rights reserved.",
            icpFilingEnabled: true,
            icpFilingNumber: "蜀ICP备2026000000号-1",
        });

        expect(appearance).toMatchObject({
            schemaVersion: 14,
            brandName: "HIMA Studio",
            brandSlug: "hima-studio",
            seoTitle: "HIMA Studio - AI 影视工作台",
            seoKeywords: "AI 影视,短剧,画布",
            footerCopyright: "© 2026 HIMA Studio. All rights reserved.",
            icpFilingEnabled: true,
            icpFilingNumber: "蜀ICP备2026000000号-1",
        });
        expect(appearance).not.toHaveProperty("skinId");
        expect(appearance).not.toHaveProperty("activeSkin");
    });

    test("composer glow color is normalized and unsafe values fall back", () => {
        expect(normalizePublicAppearance({ composerGlowColor: "#c7c4ff" }).composerGlowColor).toBe("#C7C4FF");
        expect(normalizePublicAppearance({ composerGlowColor: "red; background: url(javascript:alert(1))" }).composerGlowColor).toBe("#B9DEFF");
        expect(normalizePublicAppearance({ composerGlowEnabled: false, composerGlowIntensity: 65, composerGlowSize: 150, composerGlowPositionX: 72, composerGlowPositionY: -32 })).toMatchObject({
            composerGlowEnabled: false,
            composerGlowIntensity: 65,
            composerGlowSize: 150,
            composerGlowPositionX: 72,
            composerGlowPositionY: -32,
        });
        expect(normalizePublicAppearance({ composerGlowIntensity: 999, composerGlowSize: 999, composerGlowPositionX: -1, composerGlowPositionY: 999 })).toMatchObject({
            composerGlowEnabled: true,
            composerGlowIntensity: 100,
            composerGlowSize: 100,
            composerGlowPositionX: 50,
            composerGlowPositionY: 0,
        });
    });

    test("metadata uses fixed classic colors for light and dark mode", () => {
        const meta = new Map<string, string>();
        const iconAttributes = new Map([
            ["type", "image/x-icon"],
            ["sizes", "32x32"],
        ]);
        const icon = { href: "", removeAttribute: (name: string) => iconAttributes.delete(name) };
        const target = {
            title: "",
            documentElement: { classList: { contains: () => false } },
            head: { appendChild: () => undefined },
            defaultView: undefined,
            createElement: () => {
                let key = "";
                return {
                    rel: "",
                    href: "",
                    setAttribute: (_attribute: string, value: string) => {
                        key = value;
                    },
                    set content(value: string) {
                        meta.set(key, value);
                    },
                    remove: () => meta.delete(key),
                };
            },
            querySelector: (selector: string) => {
                if (selector === 'link[rel~="icon"]') return icon;
                const match = selector.match(/meta\[(?:name|property)="([^"]+)"\]/);
                if (!match) return null;
                return {
                    set content(value: string) {
                        meta.set(match[1], value);
                    },
                    remove: () => meta.delete(match[1]),
                };
            },
        } as unknown as Document;

        applyAppearanceMetadata(normalizePublicAppearance(), target);
        expect(meta.get("theme-color")).toBe("#ffffff");
        expect(iconAttributes.size).toBe(0);
        target.documentElement.classList.contains = () => true;
        applyAppearanceMetadata(normalizePublicAppearance(), target);
        expect(meta.get("theme-color")).toBe("#0a0a0a");
    });

    test("site UI keeps metadata and official ICP wiring without skin controls", async () => {
        const [storeSource, footerSource, pageSource, globalStyles, adminStyles, adminTokens] = await Promise.all([
            Bun.file(new URL("../src/stores/use-appearance-store.ts", import.meta.url)).text(),
            Bun.file(new URL("../src/components/layout/site-compliance-footer.tsx", import.meta.url)).text(),
            Bun.file(new URL("../src/pages/admin/settings/appearance-settings-page.tsx", import.meta.url)).text(),
            Bun.file(new URL("../src/styles/globals.css", import.meta.url)).text(),
            Bun.file(new URL("../src/styles/admin-ui.css", import.meta.url)).text(),
            Bun.file(new URL("../src/pages/admin/theme/admin-tokens.css", import.meta.url)).text(),
        ]);

        expect(storeSource).toContain('setMeta(targetDocument, "name", "description"');
        expect(storeSource).toContain('setMeta(targetDocument, "property", "og:title"');
        expect(footerSource).toContain("https://beian.miit.gov.cn/");
        expect(footerSource).toContain('rel="noopener noreferrer"');
        expect(pageSource).not.toContain("皮肤主题");
        expect(globalStyles).toContain("--control-switch-checked-bg: #16a34a");
        expect(globalStyles).toContain("--plugin-switch-checked-bg: var(--control-switch-checked-bg)");
        expect(adminTokens).toContain("--admin-status-warning:");
        expect(adminStyles).toContain("border-radius: var(--menu-radius);");
    });
});
