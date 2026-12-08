import { describe, expect, test } from "bun:test";

describe("admin request log detail modal", () => {
    test("refreshes the current request log query from the page header", async () => {
        const page = await Bun.file(new URL("../src/pages/admin/logs/logs-page.tsx", import.meta.url)).text();

        expect(page).toContain('aria-label="刷新列表"');
        expect(page).toContain("onClick={() => setRetry((value) => value + 1)}");
        expect(page).toContain("[keyword, status, recordType, capability, fromDay, toDay, userId, modelFilter, channelId, currentUserId, page, pageSize, retry, updateUrl]");
        expect(page).toContain("const autoRefreshIntervals = [30, 60, 120] as const");
        expect(page).toContain('label: "启用自动刷新"');
        expect(page).toContain("`自动刷新：${countdown} 秒`");
        expect(page).toContain("setRetry((value) => value + 1)");
        expect(page).toContain(":api-log-auto-refresh`");
    });

    test("keeps search input local while the IME is composing and commits the final keyword", async () => {
        const page = await Bun.file(new URL("../src/pages/admin/logs/logs-page.tsx", import.meta.url)).text();

        expect(page).toContain("const [keywordDraft, setKeywordDraft] = useState(keyword)");
        expect(page).toContain("useDebouncedValue(keywordDraft)");
        expect(page).toMatch(/setSearchParams\(\s*\(current\) =>/);
        expect(page).toContain("new URLSearchParams(searchParamsRef.current || current)");
        expect(page).toContain("pendingKeywordUrlRef.current === keyword");
        expect(page).toContain("keyword={keywordDraft} onSearch={setKeywordDraft}");
        const input = await Bun.file(new URL("../src/components/ui/base/list-search-input.tsx", import.meta.url)).text();
        expect(input).toContain("composing.current = true");
        expect(input).toContain("composing.current = false");
        expect(input).toContain("if (composing.current || next === lastCommit.current) return");
        expect(page).toContain("listAdminApiLogs({ ...queryFilters, page, pageSize })");
        expect(page).toContain("keyword: keyword || undefined");
        expect(page).not.toContain("onChange={(event) => updateUrl({ filter: event.target.value");
        expect(page).not.toContain("keyword: debouncedKeyword || undefined");
    });

    test("opens compact request and cost tables in a centered modal", async () => {
        const [detail, page] = await Promise.all([Bun.file(new URL("../src/pages/admin/components/api-log-detail-drawer.tsx", import.meta.url)).text(), Bun.file(new URL("../src/pages/admin/logs/logs-page.tsx", import.meta.url)).text()]);

        expect(detail).toContain("export function ApiLogDetailModal");
        expect(detail).toContain("<AdminModal");
        expect(detail).toContain('rootClassName="api-log-detail-modal"');
        expect(detail).toContain("centered");
        expect(detail).toContain("<Descriptions");
        expect(detail).not.toContain("<AdminDrawer");
        expect(detail).toContain('import "../logs/logs-page.css"');
        expect(detail).toContain("queryAdminApiLogTask");
        expect(detail).toContain("复制报文");
        expect(page).toContain("<ApiLogDetailModal");
    });
});
