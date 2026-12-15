import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { WalletHistoryAmount, WalletHistoryBalance, WalletHistoryRow } from "@/components/layout/workspace-wallet-history-row";
import type { WalletBillingEntry, WalletHistoryEntry } from "@/services/api/wallet";

function renderEntry(entry: WalletHistoryEntry) {
    return renderToStaticMarkup(
        <>
            <WalletHistoryRow entry={entry} />
            <WalletHistoryAmount entry={entry} />
            <WalletHistoryBalance entry={entry} />
        </>,
    );
}

const settled: WalletBillingEntry = {
    id: "order-1",
    type: "billing",
    billingOrderId: "order-1",
    billingStatus: "settled",
    reservedMicrocredits: 11_666,
    chargedMicrocredits: 3_904,
    refundedMicrocredits: 7_762,
    balanceAfterMicrocredits: 133_000_000,
    model: "deepseek-v4.1-flash-1017",
    scene: "text",
    createdAt: "2026-11-17T10:47:32+08:00",
};

describe("wallet order history", () => {
    test("shows one actual charge and its historical balance without reservation details", () => {
        const html = renderEntry({ ...settled, note: "按实际 Token 结算，差额退回" });
        expect(html).toContain("模型消费");
        expect(html).toContain("<b>-0.003904</b>");
        expect(html).toContain(">133</span>");
        expect(html).not.toContain("原预留");
        expect(html).not.toContain("差额退回");
        expect(html).toContain(settled.model!);
        expect(html).not.toContain("消费退款");
        expect(html).not.toContain("+0.007762");
        expect(html.match(/<article/g)).toHaveLength(1);
    });

    test("keeps microcredit precision and zero-cost settlements", () => {
        expect(renderEntry({ ...settled, reservedMicrocredits: 55, chargedMicrocredits: 5, refundedMicrocredits: 50 })).toContain("<b>-0.000005</b>");
        const free = renderEntry({ ...settled, reservedMicrocredits: 0, chargedMicrocredits: 0, refundedMicrocredits: 0, balanceAfterMicrocredits: 0 });
        expect(free).toContain("<b>0</b>");
        expect(free).toContain(">0</span>");
        expect(free).not.toContain("-0");
        expect(free).not.toContain("待结算");
        expect(renderEntry({ ...settled, balanceAfterMicrocredits: null })).toContain("历史余额未记录");
    });

    test("shows only the final total for a supplemental charge", () => {
        const html = renderEntry({ ...settled, reservedMicrocredits: 10, chargedMicrocredits: 25, refundedMicrocredits: 0 });
        expect(html).toContain("<b>-0.000025</b>");
        expect(html).not.toContain("补扣");
        expect(html).not.toContain("原预留");
    });

    test("distinguishes full returns, pending settlement and review", () => {
        const refunded = renderEntry({ ...settled, billingStatus: "refunded", chargedMicrocredits: 0, refundedMicrocredits: 11_666, note: "任务取消" });
        expect(refunded).toContain("已退款");
        expect(refunded).toContain("<b>0</b>");
        expect(refunded).toContain(">133</span>");
        expect(refunded).not.toContain("已释放");
        expect(refunded).not.toContain("实际消耗");
        for (const billingStatus of ["reserved", "running", "uncertain"] as const) {
            const html = renderEntry({ ...settled, billingStatus, chargedMicrocredits: 0, refundedMicrocredits: 0 });
            expect(html).toContain(billingStatus === "uncertain" ? "费用待核对" : "待结算");
            expect(html).not.toContain("冻结");
            expect(html).toContain("结算后显示余额");
            expect(html).not.toContain(">133</span>");
            expect(html).not.toContain("实际消耗 0 积分");
            expect(html).not.toContain("已释放");
            expect(html).not.toContain("<b>0</b>");
        }
    });

    test("preserves standalone income and scene-specific titles", () => {
        const income = renderEntry({ id: "topup", type: "payment_topup", amountMicrocredits: 1_000_000, createdAt: settled.createdAt });
        expect(income).toContain("在线充值");
        expect(income).toContain("+1");
        expect(income).not.toContain("原预留");
        const ark = renderToStaticMarkup(<WalletHistoryRow entry={{ ...settled, scene: "ark_asset_group", note: "角色素材组" }} />);
        expect(ark).toContain("方舟素材组");
        expect(ark).toContain("角色素材组");
        expect(ark).not.toContain("模型消费");
    });

    test("identifies the payment channel, redemption and signed admin adjustments", () => {
        const base = { id: "income", createdAt: settled.createdAt, amountMicrocredits: 1_000_000 };
        const topup = renderEntry({ ...base, type: "payment_topup", paymentProviderId: "wechat-native", paymentProviderName: "微信支付" });
        expect(topup).toContain("在线充值");
        expect(topup).toContain("充值渠道：微信支付");
        expect(topup).toContain("+1");
        const retired = renderToStaticMarkup(<WalletHistoryRow entry={{ ...base, type: "payment_topup", paymentProviderId: "retired-channel" }} />);
        expect(retired).toContain("充值渠道：retired-channel");
        const redeem = renderToStaticMarkup(<WalletHistoryRow entry={{ ...base, type: "redeem" }} />);
        expect(redeem).toContain("兑换码充值");
        const transfer = renderToStaticMarkup(<WalletHistoryRow entry={{ ...base, type: "team_transfer", amountMicrocredits: -1_000_000, note: "fund" }} />);
        expect(transfer).toContain("团队积分划转");
        expect(transfer).not.toContain(">fund<");
        for (const type of ["admin_grant", "admin_adjustment"] as const) {
            const amountMicrocredits = type === "admin_grant" ? 1_000_000 : -1_000_000;
            const adjustment = renderEntry({ ...base, type, amountMicrocredits, note: "人工调整原因" });
            expect(adjustment).toContain("<strong>后台调整</strong>");
            expect(adjustment).toContain("人工调整原因");
            expect(adjustment).toContain(type === "admin_grant" ? "+1" : "-1");
        }
    });

    test("detail cells do not duplicate timestamps, amounts or identical notes", () => {
        const detail = renderToStaticMarkup(<WalletHistoryRow entry={{ id: "checkin", type: "checkin_bonus", amountMicrocredits: 2_000_000, createdAt: settled.createdAt, note: "签到奖励" }} />);
        expect(detail.match(/签到奖励/g)).toHaveLength(1);
        expect(detail).not.toContain("<time");
        expect(detail).not.toContain("<b>");
        const zero = renderEntry({ id: "zero", type: "admin_adjustment", amountMicrocredits: 0, createdAt: settled.createdAt });
        expect(zero).toContain("<b>0</b>");
        const debit = renderEntry({ id: "debit", type: "team_transfer", amountMicrocredits: -1_000_000, createdAt: settled.createdAt });
        expect(debit).toContain("<b>-1</b>");
    });
});

test("the real account history filters unified records and ignores stale responses", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/workspace-wallet-modal.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 30000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toContain("2 pass");
    expect(output).toContain("0 fail");
}, 30000);
