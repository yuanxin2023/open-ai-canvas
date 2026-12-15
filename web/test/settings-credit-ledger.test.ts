import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string) {
    return readFileSync(resolve(import.meta.dir, path), "utf8");
}

describe("settings credit ledger", () => {
    test("places the feature-gated ledger directly after payment orders", () => {
        const settings = source("../src/pages/settings/index.tsx");
        const orders = settings.indexOf('{ key: "orders", group: "general", label: translate("local.ui.orders")');
        const wallet = settings.indexOf('{ key: "wallet", group: "general", label: translate("local.ui.creditLedger")');
        const channels = settings.indexOf('{ key: "channels", group: "integrations"');

        expect(orders).toBeGreaterThan(-1);
        expect(wallet).toBeGreaterThan(orders);
        expect(channels).toBeGreaterThan(wallet);
        expect(settings).toContain('!["wallet", "orders"].includes(section.key) || creditsEnabled');
        expect(settings).toMatch(/wallet:\s*\(?\s*<SettingsPane>\s*<CreditLedgerPane \/>\s*<\/SettingsPane>/);
    });

    test("opens the first visible settings section by default", () => {
        const settings = source("../src/pages/settings/index.tsx");

        expect(settings).toContain('const firstVisibleSection = visibleConfigSections[0]?.key || "models"');
        expect(settings).toContain("isVisibleConfigSection(requestedSection) ? requestedSection : firstVisibleSection");
        expect(settings).toContain("setActiveTab(firstVisibleSection)");
        expect(settings).not.toContain('requestedSectionEnabled ? requestedSection : customChannelsEnabled ? "channels" : "models"');
    });

    test("keeps horizontal category scrolling on mobile only", () => {
        const settings = source("../src/pages/settings/index.tsx");

        expect(settings).toContain("overflow-x-auto");
        expect(settings).toContain("md:overflow-x-hidden");
    });

    test("renders settings categories without secondary descriptions", () => {
        const settings = source("../src/pages/settings/index.tsx");

        expect(settings).not.toContain("item.description");
        expect(settings).not.toContain('description: "查看充值记录与取消订单"');
        expect(settings).not.toContain('description: "按领域选择默认模型"');
    });

    test("uses unified wallet history with filters and paging", () => {
        const pane = source("../src/pages/settings/credit-ledger-pane.tsx");

        for (const filter of ["all", "income", "consume", "refund"]) {
            expect(pane).toContain(`value: "${filter}"`);
        }
        expect(pane).toContain("<WalletHistoryRow entry={entry} />");
        expect(pane).toContain("getWallet(targetPage, targetPageSize, targetFilter)");
        expect(pane).toContain('aria-label="结算后余额说明"');
        expect(pane).toContain("可用余额不包含冻结积分");
        expect(pane).toContain("结算后余额包含当时其他未结算任务的预留积分");
        expect(pane).toContain("requestSequence.current");
        expect(pane).toContain("pageSizeOptions={[20, 50, 100]}");
        expect(pane).toContain("scroll={{ x: 640 }}");
    });
});
