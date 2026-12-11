import { describe, expect, test } from "bun:test";

describe("personal prompt library remains available after retiring curated operations", () => {
    test("personal inspirations expose the shared create-prompt dialog", async () => {
        const [editor, editorStyles, promptsPage] = await Promise.all([
            Bun.file(new URL("../src/components/user-prompt-editor-modal.tsx", import.meta.url)).text(),
            Bun.file(new URL("../src/components/user-prompt-editor-modal.css", import.meta.url)).text(),
            Bun.file(new URL("../src/pages/prompts/index.tsx", import.meta.url)).text(),
        ]);
        expect(editor).toContain("await createUserPrompt(input)");
        expect(editor).toContain('className="product-collection-card creation-featured-card user-prompt-preview-card"');
        expect(editor).toContain('source?.trim() || "个人灵感"');
        expect(editorStyles).toContain("width: min(162px, 100%)");
        expect(editorStyles).not.toContain("aspect-ratio: 4 / 3");
        expect(promptsPage).toContain("<UserPromptEditorModal");
    });
});
