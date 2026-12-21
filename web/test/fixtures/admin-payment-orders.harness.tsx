import { expect, mock, spyOn, test } from "bun:test";
import { Window } from "happy-dom";
import type { ReactNode } from "react";

const dom = new Window({ url: "http://localhost/admin/payment-orders" });
for (const key of [
    "window",
    "document",
    "navigator",
    "localStorage",
    "HTMLElement",
    "HTMLAnchorElement",
    "HTMLBodyElement",
    "HTMLHtmlElement",
    "HTMLInputElement",
    "Element",
    "Node",
    "SVGElement",
    "ShadowRoot",
    "Event",
    "MouseEvent",
    "ResizeObserver",
    "MutationObserver",
] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: dom[key] });
}
Object.assign(globalThis, { getComputedStyle: dom.getComputedStyle.bind(dom), IS_REACT_ACT_ENVIRONMENT: true });

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { App } = await import("antd");
mock.module("../../src/pages/admin/components/admin-shell", () => ({ AdminPageFrame: ({ children }: { children: ReactNode }) => children }));
const { default: AdminPaymentsPage } = await import("../../src/pages/admin/payments/payments-page");
const { http } = await import("../../src/services/api/request");
const { useUserStore } = await import("../../src/stores/use-user-store");

test("支付订单列表按订单展示商品和完整可复制单号，用户详情单独授权", async () => {
    const user = { id: "buyer", username: "alice", displayName: "买家", email: "alice@example.com" };
    const order = { id: "order-1", productName: "积分套餐", merchantOrderNo: "PAY12345678901234567890", user, userId: user.id, createdAt: "2026-01-02T12:00:00Z", providerId: "epay", amountFen: 990, creditsMicrocredits: 100000000, status: "credited" };
    const orders = [order, { ...order, id: "order-2", productName: "会员卡", merchantOrderNo: "PAY002", user: null, userId: "deleted-user" }];
    const get = spyOn(http, "get").mockImplementation(async (path) => {
        if (path === "/admin/payments/providers") return { providers: [] };
        if (path === "/admin/payments/orders") return { orders, total: orders.length, page: 1, pageSize: 30 };
        throw new Error(`Unexpected GET ${path}`);
    });
    const admin = { id: "admin", username: "admin", displayName: "管理员", role: "admin", status: "active", usernameChangePolicy: { customized: false, limit: 3, used: 0, remaining: 3, windowDays: 30 } } as const;
    useUserStore.setState({ user: { ...admin, adminAccess: { level: "scoped", permissions: ["admin.finance.payment_orders"] } } });
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
        await act(async () =>
            root.render(
                <App>
                    <AdminPaymentsPage view="orders" />
                </App>,
            ),
        );
        const headers = Array.from(host.querySelectorAll("thead th"), (cell) => cell.textContent);
        const rows = host.querySelectorAll<HTMLTableRowElement>("tbody tr[data-row-key]");
        const product = rows[0].cells[headers.indexOf("商品 / 订单号")];
        const buyer = rows[0].cells[headers.indexOf("用户")];
        expect(product.textContent).toContain(order.productName);
        expect(product.textContent).not.toContain(user.username);
        expect(product.textContent).toContain("PAY1234567…567890");
        expect(product.querySelector(`[title="${order.merchantOrderNo}"]`)).not.toBeNull();
        await act(async () => product.querySelector<HTMLElement>(".ant-typography-copy")!.click());
        expect(await navigator.clipboard.readText()).toBe(order.merchantOrderNo);
        expect(headers.filter((title) => title === "创建时间")).toHaveLength(1);
        expect(buyer.textContent).toContain(user.email);
        expect(buyer.querySelector("button")).toBeNull();
        expect(rows[1].cells[product.cellIndex].textContent).toContain("PAY002");
        expect(rows[1].cells[buyer.cellIndex].textContent).toContain("用户不存在");

        await act(async () => useUserStore.setState({ user: { ...admin, adminAccess: { level: "full", permissions: [] } } }));
        expect(buyer.querySelector("button")?.textContent).toBe(user.displayName);
        await act(async () => product.querySelector("button.admin-table-primary-link")!.click());
        expect(document.querySelector(".ant-drawer")?.textContent).toContain(order.merchantOrderNo);
    } finally {
        await act(async () => root.unmount());
        get.mockRestore();
        await dom.happyDOM.abort();
    }
});
