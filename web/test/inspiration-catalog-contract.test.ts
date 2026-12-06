import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { catalogIdOf, curatedInspirations } from "@/lib/inspirations/catalog";
import { inspirationCoverKind } from "@/lib/inspirations/cover";
import { fillablePrompt } from "@/lib/inspirations/resolve";

test("adopted frontend catalog IDs match the backend state contract", () => {
    const base = resolve(import.meta.dir, "..");
    const files = unzipSync(readFileSync(resolve(base, "bootstrap/inspiration-content-v1.zip")));
    const entries = ["seedance", "haohaoxue", "youmind"].flatMap((name) => JSON.parse(strFromU8(files[`inspirations/${name}.json`])).entries);
    const ids = [...new Set([...entries, ...curatedInspirations].map(catalogIdOf))].sort();
    const accepted = JSON.parse(readFileSync(resolve(base, "../backend/internal/prompts/inspiration_catalog_ids.json"), "utf8"));
    expect(ids).toHaveLength(1341);
    expect(ids).toEqual(accepted);
    expect(entries.filter((entry) => inspirationCoverKind(entry.image) === "external")).toHaveLength(964);
    expect(Object.keys(files).filter((name) => name.startsWith("inspiration-thumbs/"))).toHaveLength(355);
});

test("a preserved Chinese draft cannot silently replace a newer personal original", () => {
    const item = { title: "Personal", description: "", image: "", mode: "text" as const, prompt: "Updated original", promptZh: "保留的旧中文版本", promptZhNeedsReview: true };
    expect(fillablePrompt(item)).toBe("Updated original");
    expect(item.promptZh).toBe("保留的旧中文版本");
    expect(fillablePrompt({ ...item, promptZhNeedsReview: false })).toBe("保留的旧中文版本");
});
