import { afterAll, expect, test } from "bun:test";
import { Window } from "happy-dom";
import type { WalletHistoryEntry, WalletHistoryType, WalletSummary } from "../../src/services/api/wallet";

const dom = new Window({ url: "https://canvas.example/" });
for (const [key, value] of Object.entries({
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    localStorage: dom.localStorage,
    HTMLElement: dom.HTMLElement,
    ResizeObserver: dom.ResizeObserver,
    SVGElement: dom.SVGElement,
    Element: dom.Element,
    ShadowRoot: dom.ShadowRoot,
    Event: dom.Event,
    CustomEvent: dom.CustomEvent,
    getComputedStyle: dom.getComputedStyle.bind(dom),
    IS_REACT_ACT_ENVIRONMENT: true,
})) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { App } = await import("antd");
const { MemoryRouter } = await import("react-router");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { CreditLedgerPane } = await import("../../src/pages/settings/credit-ledger-pane");
const { apiClient } = await import("../../src/services/api/request");

afterAll(() => dom.happyDOM.abort());

type WalletRequest = {
    type: WalletHistoryType;
    page: number;
    reply: (entries: WalletHistoryEntry[], total?: number) => void;
    fail: (message: string) => void;
};
const createdAt = "2026-11-17T10:47:32+08:00";
const billing: WalletHistoryEntry = {
    id: "billing",
    type: "billing",
    billingOrderId: "billing",
    billingStatus: "settled",
    reservedMicrocredits: 11_666,
    chargedMicrocredits: 3_904,
    refundedMicrocredits: 7_762,
    balanceAfterMicrocredits: 133_000_000,
    createdAt,
};
const income: WalletHistoryEntry = {
    id: "income",
    type: "payment_topup",
    amountMicrocredits: 1_000_000,
    balanceAfterMicrocredits: 134_000_000,
    paymentProviderId: "wechat-native",
    paymentProviderName: "微信支付",
    createdAt,
};

async function renderWallet() {
    const requests: WalletRequest[] = [];
    apiClient.defaults.adapter = async (request) => {
        if (request.url !== "/wallet") throw new Error(`Unexpected request ${request.url}`);
        return new Promise((resolve, reject) =>
            requests.push({
                type: request.params.type,
                page: request.params.page,
                reply: (entries, total = entries.length) => resolve({ status: 200, statusText: "OK", headers: {}, config: request, data: { code: 0, data: { entries, total, page: request.params.page, pageSize: request.params.pageSize } } }),
                fail: (message) => reject(new Error(message)),
            }),
        );
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
        root.render(
            <MemoryRouter>
                <App>
                    <CreditLedgerPane />
                </App>
            </MemoryRouter>,
        ),
    );
    return {
        requests,
        close: async () => {
            await act(async () => root.unmount());
            host.remove();
        },
    };
}
async function clickButton(label: string) {
    const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.replace(/\s/g, "") === label || item.getAttribute("aria-label") === label);
    expect(button).toBeDefined();
    expect(button!.disabled).toBe(false);
    await act(async () => button!.click());
}
async function filter(label: string) {
    const field = document.querySelector('[aria-label="流水类型"]')!;
    await act(async () => field.dispatchEvent(new dom.MouseEvent("mousedown", { bubbles: true })));
    const option = [...document.querySelectorAll<HTMLElement>(".ant-select-item-option")].find((item) => item.textContent?.trim() === label);
    expect(option).toBeDefined();
    await act(async () => option!.click());
}
test("统一历史按筛选与分页读取，晚到响应不能覆盖当前筛选", async () => {
    const view = await renderWallet();
    try {
        expect(view.requests[0]).toMatchObject({ type: "all", page: 1 });
        await act(async () => view.requests[0]!.reply([billing], 21));
        expect([...document.querySelectorAll(".workspace-wallet-ledger-amount")].map((cell) => cell.textContent)).toEqual(["-0.003904", "133"]);
        await clickButton("下一页");
        expect(view.requests[1]).toMatchObject({ type: "all", page: 2 });
        await filter("充值与调整");
        expect(view.requests[2]).toMatchObject({ type: "income", page: 1 });
        await act(async () => view.requests[2]!.reply([income], 21));
        expect(document.body.textContent).toContain("充值渠道：微信支付");
        await act(async () => view.requests[1]!.reply([{ ...billing, model: "过期消费响应" }]));
        expect(document.body.textContent).not.toContain("过期消费响应");
        expect(document.body.textContent).toContain("充值渠道：微信支付");
        expect([...document.querySelectorAll(".workspace-wallet-ledger-amount")].map((cell) => cell.textContent)).toEqual(["+1", "134"]);
        await filter("模型消费");
        expect(view.requests[3]).toMatchObject({ type: "consume", page: 1 });
        await act(async () => view.requests[3]!.reply([]));
        expect(document.body.textContent).toContain("当前筛选下没有积分流水");
    } finally {
        await view.close();
    }
});
test("读取失败保留错误提示，重试使用当前筛选", async () => {
    const view = await renderWallet();
    try {
        await act(async () => view.requests[0]!.reply([]));
        await filter("充值与调整");
        await act(async () => view.requests[1]!.fail("充值历史暂时无法读取"));
        expect(document.body.textContent).toContain("充值历史暂时无法读取");
        await clickButton("重试");
        expect(view.requests[2]).toMatchObject({ type: "income", page: 1 });
        await act(async () => view.requests[2]!.reply([]));
        expect(document.body.textContent).not.toContain("充值历史暂时无法读取");
    } finally {
        await view.close();
    }
});
