import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../backend/", import.meta.url));
const baseline = JSON.parse(readFileSync(join(root, "internal/skills/testdata/builtin-merge-baseline.json"), "utf8")) as { localIDs: string[]; newIDs: string[]; preservedBodies: Record<string, string> };
const curated = JSON.parse(readFileSync(join(root, "builtin/curated/manifest.json"), "utf8")) as { key: string; commit: string }[];
const retiredSource = readFileSync(join(root, "internal/skills/skills_retired.go"), "utf8");
const retired = new Set([...retiredSource.matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]));
for (const id of ["open-ai-canvas-image-editing", "open-ai-canvas-image-annotation", "open-ai-canvas-image-layer-split"]) retired.add(id);
const entries = readdirSync(join(root, "builtin"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, "builtin", entry.name, "SKILL.md")))
    .map((entry) => {
        const source = readFileSync(join(root, "builtin", entry.name, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
        const end = source.indexOf("\n---", 4);
        const frontmatter = source.slice(0, end);
        const match = /^\s+skillId:\s*"([^"]+)"\s*$/m.exec(frontmatter);
        if (!match) throw new Error(`Missing stable skill ID: ${entry.name}`);
        const sourceType = /^\s+source:\s*(\d+)\s*$/m.exec(frontmatter);
        return { id: match[1], source, sourceType: sourceType ? Number(sourceType[1]) : 3, body: source.slice(end + 4).trim(), disabled: /^\s+defaultDisabled:\s*true\s*$/m.test(frontmatter) };
    });

test("canonical sources retain surviving local identities and adopt the curated packages without restoring retired sources", () => {
    const expected = [...baseline.localIDs.filter((id) => !retired.has(id)), "yingce-short-drama-workflow"];
    expect(new Set(entries.map((item) => item.id)).size).toBe(entries.length);
    expect(entries.map((item) => item.id).sort()).toEqual(expected.sort());
    expect(curated.length).toBeGreaterThan(0);
    for (const item of curated) {
        expect(item.commit).toMatch(/^[0-9a-f]{40}$/);
        expect(existsSync(join(root, "builtin/curated/packages", item.key, "SKILL.md"))).toBe(true);
    }
    expect(entries.some((item) => /^yingce-image-(editing|annotation|layer-split)$/.test(item.id))).toBe(false);
    expect(entries.every((item) => item.sourceType === 3)).toBe(true);
});

test("surviving legacy card bodies remain byte-equivalent; retired history is protected by database synchronization tests", () => {
    expect(Object.keys(baseline.preservedBodies)).toHaveLength(75);
    for (const [id, hash] of Object.entries(baseline.preservedBodies)) {
        if (retired.has(id)) continue;
        const body = entries.find((item) => item.id === id)?.body;
        expect(body).toBeDefined();
        expect(createHash("sha256").update(body!).digest("hex")).toBe(hash);
    }
});

test("the retained preset recipes reference the current canonical and curated catalog", () => {
    const data = JSON.parse(readFileSync(join(root, "internal/skills/seed/presets.json"), "utf8")) as { presets: { presetId: string; skillIds: string[] }[] };
    expect(data.presets).toHaveLength(7);
    expect(new Set(data.presets.map((preset) => preset.presetId)).size).toBe(7);
    const ids = new Set([...entries.map((item) => item.id), ...curated.map((item) => item.key)]);
    for (const preset of data.presets) {
        expect(preset.skillIds.length).toBeGreaterThan(0);
        expect(preset.skillIds.length).toBeLessThanOrEqual(8);
        expect(new Set(preset.skillIds).size).toBe(preset.skillIds.length);
        for (const id of preset.skillIds) expect(ids.has(id)).toBe(true);
    }
});
