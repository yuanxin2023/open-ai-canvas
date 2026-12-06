import { Window } from "happy-dom";
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { App } from "antd";
import { AgentAvatarVideo } from "../src/components/canvas/agent-avatar-video";
import { CanvasAppearanceEditor } from "../src/pages/admin/settings/components/canvas-appearance-editor";
import { type AgentAvatarState, agentAvatarClipForState, builtInAgentAvatarURL, DEFAULT_CANVAS_APPEARANCE, isAgentAvatarBundleManifest } from "../src/lib/canvas/agent-appearance";

const manifest = JSON.parse(readFileSync(new URL("../public/doll/avatar.json", import.meta.url), "utf8"));

describe("official built-in Agent mascot", () => {
    test("ships every clip referenced by the manifest", () => {
        expect(DEFAULT_CANVAS_APPEARANCE.avatarType).toBe("bundle");
        expect(isAgentAvatarBundleManifest(manifest)).toBe(true);
        for (const clip of Object.values(manifest.clips) as string[]) {
            const file = new URL(`../public/doll/${clip}`, import.meta.url);
            expect(existsSync(file)).toBe(true);
            expect(readFileSync(file).subarray(4, 8).toString()).toBe("ftyp");
        }
    });

    test("selects the upstream animation for all eight run states", () => {
        const expected = { idle: "idle", queued: "sleep-loop", running: "working-loop", waiting_approval: "think", completed: "wave", failed: "wipe-sweat", cancelled: "lie-down", rejected: "think" };
        for (const [state, clip] of Object.entries(expected)) expect(manifest.clips[agentAvatarClipForState(DEFAULT_CANVAS_APPEARANCE, state as AgentAvatarState, manifest)]).toBe(`mascot-${clip}.mp4`);
        for (const state of ["unknown", "toString", "constructor"]) expect(manifest.clips[agentAvatarClipForState(DEFAULT_CANVAS_APPEARANCE, state as AgentAvatarState, manifest)]).toBe("mascot-idle.mp4");
    });

    test("missing state clips fall back to idle or the first valid clip", () => {
        expect(agentAvatarClipForState(DEFAULT_CANVAS_APPEARANCE, "running", { ...manifest, clips: { idle: "idle.mp4" } })).toBe("idle");
        expect(agentAvatarClipForState(DEFAULT_CANVAS_APPEARANCE, "running", { ...manifest, clips: { wave: "wave.mp4" } })).toBe("wave");
    });

    test("rejects malformed dimensions, empty clips and external or traversal paths", () => {
        for (const value of [null, [], { ...manifest, width: 0 }, { ...manifest, height: 5000 }, { ...manifest, width: 1.5 }, { ...manifest, clips: {} }, { ...manifest, clips: [] }]) expect(isAgentAvatarBundleManifest(value)).toBe(false);
        for (const file of ["../idle.mp4", "https://example.com/a.mp4", "/a.mp4", "x.js", ".mp4"]) expect(isAgentAvatarBundleManifest({ ...manifest, clips: { idle: file } })).toBe(false);
    });

    test("resolves bundled media on the app origin", () => {
        expect(builtInAgentAvatarURL("mascot-idle.mp4")).toBe("/doll/mascot-idle.mp4");
    });

    test("muted inline playback is disabled for reduced motion", () => {
        const playing = renderToStaticMarkup(<AgentAvatarVideo src="/doll/mascot-idle.mp4" />);
        const paused = renderToStaticMarkup(<AgentAvatarVideo src="/doll/mascot-idle.mp4" paused />);
        expect(playing).toContain("canvas-agent-keyed-video");
        expect(playing).toContain("muted");
        expect(playing).toContain("playsInline");
        expect(paused).not.toContain("autoPlay");
        expect(paused).toContain("canvas-agent-keyed-video");
    });

    test("admin displays the selected mascot inside the preview and retains Live2D controls", () => {
        const value = { ...DEFAULT_CANVAS_APPEARANCE, live2dResourceId: "existing-model", live2dEntry: "model.model3.json" };
        const markup = browserMarkup(() =>
            renderToStaticMarkup(
                <App>
                    <CanvasAppearanceEditor value={value} onChange={() => {}} disabled={false} onUploading={() => {}} />
                </App>,
            ),
        );
        const preview = markup.slice(markup.indexOf('aria-label="Agent 形象预览"'));
        expect(preview).toContain('src="/doll/mascot-idle.mp4"');
        expect(preview).not.toContain("导入 Live2D 模型");
        expect(markup).toContain("预览已有 Live2D");
        expect(markup).toContain("移除模型引用");
    });
});

function browserMarkup(render: () => string) {
    const dom = new Window({ url: "https://canvas.example/" });
    const globals = { window: dom, document: dom.document, navigator: dom.navigator, HTMLElement: dom.HTMLElement, Element: dom.Element, SVGElement: dom.SVGElement, ShadowRoot: dom.ShadowRoot, getComputedStyle: dom.getComputedStyle.bind(dom) };
    const before = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    try {
        return render();
    } finally {
        dom.happyDOM.abort();
        for (const [key, descriptor] of before) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    }
}
