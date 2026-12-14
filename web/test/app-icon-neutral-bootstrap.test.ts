import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const readProjectFile = (relative: string) => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

// 静态 HTML 在 SEO 标记块内保留中性图标，配置品牌后由后端渲染公开图标地址。
describe("app icon bootstrap", () => {
    const indexHtml = readProjectFile("index.html");
    const appearanceStore = readProjectFile("src/stores/use-appearance-store.ts");

    test("index.html keeps the neutral icon inside the metadata block", () => {
        expect(indexHtml).toMatch(/<!--site-metadata:start-->[\s\S]*<link rel="icon" href="data:," \/>[\s\S]*<!--site-metadata:end-->/);
        expect(indexHtml).not.toContain('href="/favicon.ico"');
    });

    test("the static default never points at the runtime brand logo", () => {
        expect(indexHtml).not.toContain('href="/logo.svg"');
    });

    test("the appearance store keeps writing the configured brand icon", () => {
        expect(appearanceStore).toContain('link[rel~="icon"]');
        expect(appearanceStore).toContain("favicon.href = appearanceLogoURL(");
        expect(appearanceStore).toContain('favicon.removeAttribute("type")');
        expect(appearanceStore).toContain('favicon.removeAttribute("sizes")');
    });
});
