import { PaymentBrandIcon } from "@/components/payment-brand-icons";
import { Callout } from "@/pages/admin/ui/controls";
import { App, Button, DatePicker, Descriptions, Drawer, Form, Input, InputNumber, Select, Typography } from "antd";
import { AdminDrawer } from "@/pages/admin/ui/overlays";
import { AdminFieldTag, AdminRecordCell, AdminRecordFacts, AdminRecordTime } from "../ui/record";
import { Switch } from "@/pages/admin/ui/controls";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import { Eye, RefreshCw, Search, Settings2, Trash2, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { PaginationBar } from "@/pages/admin/components/admin-ui";
import { paymentOrderGrantLabel } from "@/lib/payment-order-grant";
import { paymentOrderStatus } from "@/lib/payment-order-status";
import { formatCredits } from "@/constant/credits";
import {
    closeAdminPaymentOrder,
    deleteAdminPaymentOrder,
    exportAdminPaymentOrders,
    exportAdminPaymentReconciliations,
    exportAdminPaymentReconciliationItems,
    listAdminPaymentOrders,
    listAdminPaymentProviders,
    listAdminPaymentReconciliationItems,
    listAdminPaymentReconciliations,
    queryAdminPaymentOrder,
    runAdminPaymentReconciliation,
    updateAdminPaymentProvider,
    type AdminPaymentProvider,
    type AdminPaymentOrder,
    type PaymentOrder,
    type PaymentOrderFilters,
    type PaymentReconciliationFilters,
    type PaymentReconciliationItem,
    type PaymentReconciliationRun,
} from "@/services/api/payments";

import { AdminPageFrame } from "../components/admin-shell";
import { AdminDataTable, AdminExportButton, AdminRowActions, AdminStatusBadge, AdminTableEmpty, configuredSecretText } from "../components/admin-ui";
import { AdminUserDetailModal } from "../components/admin-user-detail-drawer";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { useUserStore } from "@/stores/use-user-store";

type ProviderFormValues = {
    enabled: boolean;
    closeAfterMinutes: number;
    values: Record<string, string>;
};

const reconciliationResult: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "error" | "info" }> = {
    unchecked: { label: "待核对", tone: "neutral" },
    invalid_bill_record: { label: "账单明细异常", tone: "error" },
    matched: { label: "一致", tone: "success" },
    recovered: { label: "已自动补发", tone: "info" },
    local_order_not_found: { label: "本地订单缺失", tone: "error" },
    provider_record_missing: { label: "渠道记录缺失", tone: "error" },
    amount_mismatch: { label: "金额不一致", tone: "error" },
    trade_no_mismatch: { label: "交易号不一致", tone: "error" },
    credit_failed: { label: "补发失败", tone: "error" },
};

function reconciliationStatus(run: PaymentReconciliationRun) {
    if (run.status === "running") return { label: "执行中", tone: "info" } as const;
    if (run.status === "failed") return { label: run.billImportedAt ? "核对未完成" : "账单未导入", tone: "error" } as const;
    return { label: run.errorItems ? "核对完成，有差异" : "核对完成，无差异", tone: run.errorItems ? "warning" : "success" } as const;
}

type AdminPaymentView = "providers" | "orders" | "reconciliation";

const paymentPageMeta: Record<AdminPaymentView, { title: string; description: string }> = {
    providers: { title: "支付渠道", description: "管理系统支付适配器" },
    orders: { title: "支付订单", description: "查询支付订单，关闭未完成订单或隐藏已关闭订单" },
    reconciliation: { title: "支付对账", description: "执行并查看支付渠道 T+1 对账" },
};

export default function AdminPaymentsPage({ view = "providers" }: { view?: AdminPaymentView }) {
    const { message, modal } = App.useApp();
    const adminAccess = useUserStore((state) => state.user?.adminAccess);
    const canViewUserDetails = hasAdminPermission(adminAccess, "admin.users.accounts");
    const [providers, setProviders] = useState<AdminPaymentProvider[]>([]);
    const [loading, setLoading] = useState(true);

    const [providerDrawer, setProviderDrawer] = useState<AdminPaymentProvider>();
    const [providerSaving, setProviderSaving] = useState(false);
    const [providerForm] = Form.useForm<ProviderFormValues>();

    const [orders, setOrders] = useState<AdminPaymentOrder[]>([]);
    const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
    const [selectedOrder, setSelectedOrder] = useState<AdminPaymentOrder | null>(null);
    const [orderTotal, setOrderTotal] = useState(0);
    const [orderPage, setOrderPage] = useState(1);
    const [orderPageSize, setOrderPageSize] = useState(30);
    const [orderStatusFilter, setOrderStatusFilter] = useState("all");
    const [orderKeyword, setOrderKeyword] = useState("");
    const [orderProviderFilter, setOrderProviderFilter] = useState("all");
    const [orderTimeField, setOrderTimeField] = useState<"created" | "paid" | "credited">("created");
    const [orderDates, setOrderDates] = useState<[Dayjs | null, Dayjs | null] | null>(null);
    const [appliedOrders, setAppliedOrders] = useState<PaymentOrderFilters>({ timeField: "created" });
    const [ordersReady, setOrdersReady] = useState(false);
    const orderRequest = useRef<AbortController | null>(null);
    const [ordersLoading, setOrdersLoading] = useState(false);
    const [orderActionId, setOrderActionId] = useState("");

    const [runs, setRuns] = useState<PaymentReconciliationRun[]>([]);
    const [runTotal, setRunTotal] = useState(0);
    const [runPage, setRunPage] = useState(1);
    const [runPageSize, setRunPageSize] = useState(30);
    const [runsLoading, setRunsLoading] = useState(false);
    const [runProviderFilter, setRunProviderFilter] = useState("all");
    const [runStatusFilter, setRunStatusFilter] = useState("all");
    const [runDates, setRunDates] = useState<[Dayjs | null, Dayjs | null] | null>(null);
    const [appliedRuns, setAppliedRuns] = useState<PaymentReconciliationFilters>({});
    const [runsReady, setRunsReady] = useState(false);
    const runRequest = useRef<AbortController | null>(null);
    const [runningBill, setRunningBill] = useState(false);
    const [billProviderId, setBillProviderId] = useState("");
    const [billDate, setBillDate] = useState<Dayjs>(dayjs().subtract(1, "day"));
    const [detailRun, setDetailRun] = useState<PaymentReconciliationRun>();
    const [detailItems, setDetailItems] = useState<PaymentReconciliationItem[]>([]);
    const [detailTotal, setDetailTotal] = useState(0);
    const [detailPage, setDetailPage] = useState(1);
    const [detailPageSize, setDetailPageSize] = useState(50);
    const [detailResult, setDetailResult] = useState("all");
    const [detailLoading, setDetailLoading] = useState(false);
    const [detailReady, setDetailReady] = useState(false);
    const detailRequest = useRef<AbortController | null>(null);

    const orderFilters: PaymentOrderFilters = {
        timeField: orderTimeField,
        status: orderStatusFilter === "all" ? undefined : orderStatusFilter,
        keyword: orderKeyword.trim() || undefined,
        providerId: orderProviderFilter === "all" ? undefined : orderProviderFilter,
        from: orderDates?.[0]?.format("YYYY-MM-DD"),
        to: orderDates?.[1]?.format("YYYY-MM-DD"),
    };
    const runFilters: PaymentReconciliationFilters = {
        providerId: runProviderFilter === "all" ? undefined : runProviderFilter,
        status: runStatusFilter === "all" ? undefined : runStatusFilter,
        from: runDates?.[0]?.format("YYYY-MM-DD"),
        to: runDates?.[1]?.format("YYYY-MM-DD"),
    };
    const ordersDirty = JSON.stringify(orderFilters) !== JSON.stringify(appliedOrders);
    const runsDirty = JSON.stringify(runFilters) !== JSON.stringify(appliedRuns);

    const loadBase = async () => {
        setLoading(true);
        try {
            const providerResult = await listAdminPaymentProviders();
            setProviders(providerResult.providers);
            setBillProviderId((current) => current || providerResult.providers.find((item) => item.configured && item.supportsReconciliation)?.id || providerResult.providers.find((item) => item.supportsReconciliation)?.id || "");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "读取支付配置失败");
        } finally {
            setLoading(false);
        }
    };

    const loadOrders = async (page = orderPage, pageSize = orderPageSize, filters = appliedOrders) => {
        orderRequest.current?.abort();
        const controller = new AbortController();
        orderRequest.current = controller;
        setOrdersLoading(true);
        setOrdersReady(false);
        try {
            const result = await listAdminPaymentOrders({ ...filters, page, pageSize }, controller.signal);
            if (controller.signal.aborted) return;
            setOrders(result.orders);
            setOrderTotal(result.total);
            setOrderPage(result.page);
            setOrderPageSize(result.pageSize);
            setAppliedOrders(filters);
            setOrdersReady(true);
        } catch (error) {
            if (!controller.signal.aborted) message.error(error instanceof Error ? error.message : "读取支付订单失败");
        } finally {
            if (!controller.signal.aborted) setOrdersLoading(false);
        }
    };

    const loadRuns = async (page = runPage, pageSize = runPageSize, filters = appliedRuns) => {
        runRequest.current?.abort();
        const controller = new AbortController();
        runRequest.current = controller;
        setRunsLoading(true);
        setRunsReady(false);
        try {
            const result = await listAdminPaymentReconciliations({ ...filters, page, pageSize }, controller.signal);
            if (controller.signal.aborted) return;
            setRuns(result.runs);
            setRunTotal(result.total);
            setRunPage(result.page);
            setRunPageSize(result.pageSize);
            setAppliedRuns(filters);
            setRunsReady(true);
        } catch (error) {
            if (!controller.signal.aborted) message.error(error instanceof Error ? error.message : "读取对账记录失败");
        } finally {
            if (!controller.signal.aborted) setRunsLoading(false);
        }
    };

    useEffect(() => {
        const requests: Promise<void>[] = [loadBase()];
        if (view === "orders") requests.push(loadOrders(1, orderPageSize));
        if (view === "reconciliation") requests.push(loadRuns(1, runPageSize));
        void Promise.all(requests);
        return () => {
            orderRequest.current?.abort();
            runRequest.current?.abort();
            detailRequest.current?.abort();
        };
    }, [view]);

    const refresh = async () => {
        if (view === "orders") await loadOrders();
        else if (view === "reconciliation") await loadRuns();
        else await loadBase();
    };

    const openProvider = (provider: AdminPaymentProvider) => {
        providerForm.resetFields();
        const configValues = { ...(provider.values || {}) };
        for (const field of provider.configFields) {
            if (!configValues[field.name] && field.default !== undefined && field.default !== null) configValues[field.name] = String(field.default);
        }
        providerForm.setFieldsValue({ enabled: provider.configEnabled, closeAfterMinutes: provider.closeAfterMinutes || 30, values: configValues });
        setProviderDrawer(provider);
    };

    const saveProvider = async () => {
        if (!providerDrawer) return;
        const values = await providerForm.validateFields();
        setProviderSaving(true);
        try {
            await updateAdminPaymentProvider(providerDrawer.id, {
                enabled: values.enabled,
                closeAfterMinutes: values.closeAfterMinutes,
                values: Object.fromEntries(Object.entries(values.values || {}).map(([key, value]) => [key, String(value || "")])),
            });
            message.success(`${providerDrawer.name}配置已保存为新版本`);
            setProviderDrawer(undefined);
            await loadBase();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "保存支付渠道失败");
        } finally {
            setProviderSaving(false);
        }
    };

    const queryOrder = async (order: PaymentOrder) => {
        setOrderActionId(order.id);
        try {
            await queryAdminPaymentOrder(order.id);
            message.success("已向支付渠道查单");
            await loadOrders();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "查单失败");
        } finally {
            setOrderActionId("");
        }
    };

    const closeOrder = (order: PaymentOrder) => {
        modal.confirm({
            title: "关闭未支付订单？",
            content: "系统会先向支付渠道查单；若渠道已支付则立即入账，否则执行关单。",
            okText: "查单并关单",
            cancelText: "取消",
            onOk: async () => {
                setOrderActionId(order.id);
                try {
                    await closeAdminPaymentOrder(order.id);
                    message.success("订单状态已更新");
                    await loadOrders();
                } catch (error) {
                    message.error(error instanceof Error ? error.message : "关单失败");
                    throw error;
                } finally {
                    setOrderActionId("");
                }
            },
        });
    };

    const deleteOrder = (order: PaymentOrder) => {
        modal.confirm({
            title: "删除已关闭订单？",
            content: "订单只会从后台列表隐藏，支付、入账、对账和审计记录会保留。此操作不可在后台恢复。",
            okText: "确认删除",
            cancelText: "取消",
            okButtonProps: { danger: true },
            onOk: async () => {
                setOrderActionId(order.id);
                try {
                    await deleteAdminPaymentOrder(order.id);
                    message.success("订单已从后台隐藏");
                    await loadOrders();
                } catch (error) {
                    message.error(error instanceof Error ? error.message : "删除订单失败");
                    throw error;
                } finally {
                    setOrderActionId("");
                }
            },
        });
    };

    const runReconciliation = async () => {
        if (!billProviderId || !billDate) return;
        setRunningBill(true);
        try {
            const result = await runAdminPaymentReconciliation({ providerId: billProviderId, billDate: billDate.format("YYYY-MM-DD") });
            if (result.run.status === "running") {
                message.info("该渠道与账单日期的对账正在执行，请稍后刷新查看结果");
            } else {
                message.success(result.run.recoveredItems ? `对账完成，自动补发 ${result.run.recoveredItems} 笔` : "对账完成");
            }
            await loadRuns(1, runPageSize);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "执行对账失败");
            await loadRuns(1, runPageSize);
        } finally {
            setRunningBill(false);
        }
    };

    const openRunDetails = async (run: PaymentReconciliationRun, page = 1, pageSize = detailPageSize, result = detailResult) => {
        detailRequest.current?.abort();
        const controller = new AbortController();
        detailRequest.current = controller;
        setDetailRun(run);
        setDetailResult(result);
        setDetailLoading(true);
        setDetailReady(false);
        try {
            const response = await listAdminPaymentReconciliationItems(run.id, { result: result === "all" ? undefined : result, page, pageSize }, controller.signal);
            if (controller.signal.aborted) return;
            setDetailRun(response.run);
            setDetailItems(response.items);
            setDetailTotal(response.total);
            setDetailPage(response.page);
            setDetailPageSize(response.pageSize);
            setDetailReady(true);
        } catch (error) {
            if (!controller.signal.aborted) message.error(error instanceof Error ? error.message : "读取对账明细失败");
        } finally {
            if (!controller.signal.aborted) setDetailLoading(false);
        }
    };

    const providerNames = useMemo(() => Object.fromEntries(providers.map((item) => [item.id, item.name])), [providers]);

    const providerColumns: ColumnsType<AdminPaymentProvider> = [
        {
            title: "支付渠道",
            key: "provider",
            render: (_, provider) => (
                <div className="flex items-center gap-3">
                    <PaymentBrandIcon providerId={provider.id} />
                    <div>
                        <div className="flex items-center gap-2 font-medium">
                            {provider.name}
                            {provider.pluginId === "official-payment-zpay" ? <span className="rounded bg-foreground/8 px-1.5 py-0.5 text-[10px] font-semibold text-foreground/55">ZPAY</span> : null}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-foreground/45">{provider.id}</div>
                    </div>
                </div>
            ),
        },
        { title: "支付方式", dataIndex: "checkoutMode", width: 120, render: (value) => <AdminFieldTag>{value === "qr_code" ? "扫码支付" : "网站跳转"}</AdminFieldTag> },
        {
            title: "状态",
            key: "status",
            width: 180,
            align: "center",
            render: (_, provider) => (
                <div className="flex flex-col items-center gap-2">
                    <AdminStatusBadge label={provider.enabled ? "可用" : "不可用"} tone={provider.enabled ? "success" : "neutral"} />
                    <span className="text-xs text-foreground/45">
                        插件{provider.pluginEnabled ? "已开放" : "已停用"} · 配置{provider.configEnabled ? "已启用" : "已停用"}
                    </span>
                </div>
            ),
        },
        { title: "未支付自动关闭", dataIndex: "closeAfterMinutes", width: 150, align: "center", render: (value) => `${value || 30} 分钟` },
        { title: "配置版本", dataIndex: "version", width: 105, align: "center", render: (value) => (value ? `v${value}` : "未配置") },
        {
            title: "操作",
            key: "actions",
            width: 100,
            align: "center",
            render: (_, provider) => (
                <Button size="small" icon={<Settings2 className="size-3.5" />} onClick={() => openProvider(provider)}>
                    配置
                </Button>
            ),
        },
    ];

    const orderColumns: ColumnsType<AdminPaymentOrder> = [
        { title: "创建时间", dataIndex: "createdAt", width: 115, render: (value: string) => <AdminRecordTime value={value} /> },
        {
            title: "商品 / 订单号",
            key: "order",
            width: 215,
            render: (_, order) => (
                <AdminRecordCell
                    primary={
                        <button type="button" className="admin-table-primary-link" title={order.productName} onClick={() => setSelectedOrder(order)}>
                            {order.productName}
                        </button>
                    }
                    secondary={
                        <Typography.Text className="font-mono text-xs" title={order.merchantOrderNo} copyable={{ text: order.merchantOrderNo }}>
                            {order.merchantOrderNo.length > 20 ? `${order.merchantOrderNo.slice(0, 10)}…${order.merchantOrderNo.slice(-6)}` : order.merchantOrderNo}
                        </Typography.Text>
                    }
                />
            ),
        },
        {
            title: "用户",
            key: "user",
            width: 205,
            render: (_, { user, userId }) =>
                user ? (
                    <AdminRecordCell
                        primary={
                            canViewUserDetails ? (
                                <button type="button" className="admin-table-primary-link" title={user.displayName || user.username} onClick={() => setSelectedUserId(user.id)}>
                                    {user.displayName || user.username}
                                </button>
                            ) : (
                                user.displayName || user.username
                            )
                        }
                        secondary={`@${user.username} · ${user.email || "未填写邮箱"}`}
                    />
                ) : (
                    <AdminRecordCell primary="用户不存在" secondary={userId && <Typography.Text className="text-xs" title={userId} copyable={{ text: userId }}>{`${userId.slice(0, 8)}…${userId.slice(-6)}`}</Typography.Text>} />
                ),
        },
        {
            title: "渠道",
            dataIndex: "providerId",
            width: 150,
            render: (value) => (
                <span className="inline-flex items-center gap-2">
                    <PaymentBrandIcon providerId={value} compact />
                    {providerNames[value] || value}
                </span>
            ),
        },
        {
            title: "金额 / 权益",
            key: "amount",
            width: 170,
            align: "right",
            render: (_, order) => (
                <div>
                    <div className="font-medium tabular-nums">¥ {(order.amountFen / 100).toFixed(2)}</div>
                    <div className="text-xs text-foreground/45">{paymentOrderGrantLabel(order)}</div>
                </div>
            ),
        },
        {
            title: "状态",
            dataIndex: "status",
            width: 150,
            align: "center",
            render: (value, order) => (
                <div className="space-y-1">
                    <AdminStatusBadge {...(paymentOrderStatus[value] || { label: value, tone: "neutral" as const })} />
                    {order.closurePending ? <div className="text-xs">渠道待确认</div> : null}
                    {order.inventoryOversold ? <AdminStatusBadge label="库存超售待核对" tone="error" /> : null}
                </div>
            ),
        },
        {
            title: "操作",
            key: "actions",
            width: 150,
            fixed: "right",
            align: "center",
            render: (_, order) => (
                <AdminRowActions
                    primary={{ label: "详情", icon: <Eye className="size-3.5" />, onClick: () => setSelectedOrder(order) }}
                    visibleActionCount={0}
                    actions={[
                        { key: "sync", label: "同步支付状态", icon: <RefreshCw className="size-3.5" />, disabled: Boolean(orderActionId) || order.status === "credited", onClick: () => queryOrder(order) },
                        {
                            key: "close",
                            label: "关闭订单",
                            icon: <XCircle className="size-3.5" />,
                            danger: true,
                            disabled: Boolean(orderActionId) || !["created", "pending", "create_failed", "closing"].includes(order.status),
                            onClick: () => closeOrder(order),
                        },
                        {
                            key: "delete",
                            label: "删除订单",
                            icon: <Trash2 className="size-3.5" />,
                            danger: true,
                            disabled: Boolean(orderActionId) || order.status !== "closed",
                            onClick: () => deleteOrder(order),
                        },
                    ]}
                />
            ),
        },
    ];

    const runColumns: ColumnsType<PaymentReconciliationRun> = [
        { title: "账单日期", dataIndex: "billDate", width: 120, render: (value: string) => <AdminRecordCell primary={value} /> },
        {
            title: "渠道",
            dataIndex: "providerId",
            width: 190,
            render: (value) => (
                <span className="inline-flex items-center gap-2">
                    <PaymentBrandIcon providerId={value} compact />
                    {providerNames[value] || value}
                </span>
            ),
        },
        {
            title: "状态",
            dataIndex: "status",
            width: 130,
            align: "center",
            render: (_, run) => <AdminStatusBadge {...reconciliationStatus(run)} />,
        },
        { title: "一致", dataIndex: "matchItems", width: 80, align: "right" },
        { title: "自动补发", dataIndex: "recoveredItems", width: 100, align: "right", render: (value) => <span className={value ? "font-medium text-status-success" : ""}>{value}</span> },
        { title: "异常", dataIndex: "errorItems", width: 80, align: "right", render: (value) => <span className={value ? "font-medium text-status-error" : ""}>{value}</span> },
        { title: "完成时间", dataIndex: "completedAt", width: 125, render: (value?: string) => (value ? <AdminRecordTime value={value} /> : "—") },
        {
            title: "明细",
            key: "actions",
            width: 90,
            align: "center",
            render: (_, run) => (
                <Button type="text" size="small" icon={<Eye className="size-3.5" />} onClick={() => void openRunDetails(run, 1, detailPageSize, "all")}>
                    查看
                </Button>
            ),
        },
    ];

    const detailColumns: ColumnsType<PaymentReconciliationItem> = [
        {
            title: "商户订单号",
            dataIndex: "merchantOrderNo",
            width: 250,
            render: (value: string) =>
                value ? (
                    <Typography.Text className="break-all font-mono text-xs" copyable>
                        {value}
                    </Typography.Text>
                ) : (
                    "—"
                ),
        },
        {
            title: "渠道交易号",
            dataIndex: "providerTradeNo",
            width: 220,
            render: (value?: string) =>
                value ? (
                    <Typography.Text className="break-all font-mono text-xs" copyable>
                        {value}
                    </Typography.Text>
                ) : (
                    "—"
                ),
        },
        { title: "金额", dataIndex: "amountFen", width: 110, align: "right", render: (value, item) => `${item.currency} ${(value / 100).toFixed(2)}` },
        { title: "结果", dataIndex: "result", width: 135, render: (value) => <AdminStatusBadge {...(reconciliationResult[value] || { label: value, tone: "neutral" as const })} /> },
        { title: "说明", dataIndex: "detail", render: (value, item) => value || (item.result === "matched" ? "账单与本地订单一致" : "—") },
    ];

    return (
        <AdminPageFrame
            title={paymentPageMeta[view].title}
            description={paymentPageMeta[view].description}
            actions={
                <Button icon={<RefreshCw className="size-4" />} loading={loading || (view === "orders" && ordersLoading) || (view === "reconciliation" && runsLoading)} onClick={() => void refresh()}>
                    刷新
                </Button>
            }
            scroll
        >
            {
                [
                    {
                        key: "providers",
                        label: "支付渠道",
                        children: <AdminDataTable table={{ rowKey: "id", loading, columns: providerColumns, dataSource: providers, pagination: false, scroll: { x: 980 } }} empty={<AdminTableEmpty title="没有发现支付渠道插件" />} />,
                    },
                    {
                        key: "orders",
                        label: "支付订单",
                        children: (
                            <AdminDataTable
                                toolbar={
                                    <Input
                                        className="app-list-search"
                                        allowClear
                                        prefix={<Search className="size-4 text-foreground/40" />}
                                        value={orderKeyword}
                                        placeholder="搜索名称、用户名、邮箱、订单号"
                                        title="支持名称、用户名、邮箱、订单号、渠道交易号和完整用户 ID"
                                        onChange={(event) => setOrderKeyword(event.target.value)}
                                        onPressEnter={() => void loadOrders(1, orderPageSize, orderFilters)}
                                    />
                                }
                                toolbarFilters={
                                    <>
                                        <Select
                                            className="w-36"
                                            aria-label="订单状态"
                                            value={orderStatusFilter}
                                            onChange={setOrderStatusFilter}
                                            options={[{ value: "all", label: "全部状态" }, ...Object.entries(paymentOrderStatus).map(([value, item]) => ({ value, label: item.label }))]}
                                        />
                                        <Select
                                            className="min-w-44"
                                            aria-label="订单支付渠道"
                                            value={orderProviderFilter}
                                            onChange={setOrderProviderFilter}
                                            options={[{ value: "all", label: "全部支付渠道" }, ...providers.map((provider) => ({ value: provider.id, label: provider.name }))]}
                                        />
                                        <Select
                                            className="w-32"
                                            aria-label="订单时间口径"
                                            value={orderTimeField}
                                            onChange={setOrderTimeField}
                                            options={[
                                                { value: "created", label: "创建时间" },
                                                { value: "paid", label: "支付时间" },
                                                { value: "credited", label: "入账时间" },
                                            ]}
                                        />
                                        <DatePicker.RangePicker value={orderDates} onChange={setOrderDates} placeholder={["开始日期（北京时间）", "结束日期"]} />
                                    </>
                                }
                                trailing={
                                    <div className="flex flex-wrap items-center gap-2">
                                        {ordersDirty && <span className="text-xs text-foreground/45">请先查询以应用筛选条件</span>}
                                        <Button loading={ordersLoading} onClick={() => void loadOrders(1, orderPageSize, orderFilters)}>
                                            查询
                                        </Button>
                                        <span title="导出筛选后的全部订单，最多 10000 行">
                                            <AdminExportButton
                                                label="导出 CSV"
                                                disabled={ordersDirty || !ordersReady || ordersLoading || orderTotal === 0}
                                                exportFile={() => exportAdminPaymentOrders(appliedOrders)}
                                                fileName={() => `支付订单-${dayjs().format("YYYYMMDD-HHmmss")}.csv`}
                                            />
                                        </span>
                                    </div>
                                }
                                table={{ rowKey: "id", loading: ordersLoading, columns: orderColumns, dataSource: orders, pagination: false, tableLayout: "fixed", scroll: { x: 1110 } }}
                                empty={<AdminTableEmpty filtered={Boolean(appliedOrders.keyword || appliedOrders.status || appliedOrders.providerId || appliedOrders.from)} title="没有支付订单" />}
                                footer={<PaginationBar alwaysShow current={orderPage} pageSize={orderPageSize} total={orderTotal} onChange={(page, size) => void loadOrders(size !== orderPageSize ? 1 : page, size)} />}
                            />
                        ),
                    },
                    {
                        key: "reconciliation",
                        label: "支付对账",
                        children: (
                            <div className="space-y-4">
                                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-card p-3">
                                    <Select
                                        className="min-w-52"
                                        value={billProviderId || undefined}
                                        placeholder="选择支付渠道"
                                        onChange={setBillProviderId}
                                        options={providers.filter((provider) => provider.supportsReconciliation).map((provider) => ({ value: provider.id, label: provider.name, disabled: !provider.configured }))}
                                    />
                                    <DatePicker value={billDate} allowClear={false} disabledDate={(date) => !date.isBefore(dayjs(), "day") || date.isBefore(dayjs().subtract(3, "month"), "day")} onChange={(date) => date && setBillDate(date)} />
                                    <Button type="primary" loading={runningBill} disabled={!billProviderId} onClick={() => void runReconciliation()}>
                                        执行对账
                                    </Button>
                                    <span className="text-xs text-foreground/45">每日 10:15 后核对昨日账单，并补跑近三个月内未完成的支付宝账单。</span>
                                </div>
                                <AdminDataTable
                                    toolbar={
                                        <Select
                                            className="w-52"
                                            aria-label="对账支付渠道"
                                            value={runProviderFilter}
                                            onChange={setRunProviderFilter}
                                            options={[{ value: "all", label: "全部支付渠道" }, ...providers.map((provider) => ({ value: provider.id, label: provider.name }))]}
                                        />
                                    }
                                    toolbarFilters={
                                        <>
                                            <Select
                                                className="w-36"
                                                aria-label="对账执行状态"
                                                value={runStatusFilter}
                                                onChange={setRunStatusFilter}
                                                options={[
                                                    { value: "all", label: "全部状态" },
                                                    { value: "running", label: "执行中" },
                                                    { value: "completed", label: "已完成" },
                                                    { value: "failed", label: "失败" },
                                                ]}
                                            />
                                            <DatePicker.RangePicker value={runDates} onChange={setRunDates} placeholder={["账单开始日期", "账单结束日期"]} />
                                        </>
                                    }
                                    trailing={
                                        <div className="flex flex-wrap items-center gap-2">
                                            {runsDirty && <span className="text-xs text-foreground/45">请先筛选以应用条件</span>}
                                            <Button loading={runsLoading} onClick={() => void loadRuns(1, runPageSize, runFilters)}>
                                                筛选
                                            </Button>
                                            <span title="导出筛选后的全部对账汇总，含失败原因，最多 10000 行">
                                                <AdminExportButton
                                                    label="导出汇总 CSV"
                                                    disabled={runsDirty || !runsReady || runsLoading || runTotal === 0}
                                                    exportFile={() => exportAdminPaymentReconciliations(appliedRuns)}
                                                    fileName={() => `支付对账汇总-${dayjs().format("YYYYMMDD-HHmmss")}.csv`}
                                                />
                                            </span>
                                        </div>
                                    }
                                    table={{ rowKey: "id", loading: runsLoading, columns: runColumns, dataSource: runs, pagination: false, scroll: { x: 1000 } }}
                                    empty={<AdminTableEmpty title="还没有对账记录" />}
                                    footer={<PaginationBar alwaysShow current={runPage} pageSize={runPageSize} total={runTotal} onChange={(page, size) => void loadRuns(size !== runPageSize ? 1 : page, size)} />}
                                />
                            </div>
                        ),
                    },
                ].find((section) => section.key === view)?.children
            }

            <AdminDrawer title="支付订单详情" detail open={Boolean(selectedOrder)} onClose={() => setSelectedOrder(null)}>
                {selectedOrder && (
                    <Descriptions
                        column={1}
                        bordered
                        size="small"
                        items={[
                            {
                                key: "user",
                                label: "用户",
                                children: selectedOrder.user ? (
                                    canViewUserDetails ? (
                                        <button
                                            type="button"
                                            className="admin-table-primary-link"
                                            onClick={() => {
                                                setSelectedUserId(selectedOrder.user!.id);
                                                setSelectedOrder(null);
                                            }}
                                        >
                                            @{selectedOrder.user.username}
                                        </button>
                                    ) : (
                                        `@${selectedOrder.user.username}`
                                    )
                                ) : (
                                    "用户不存在"
                                ),
                            },
                            { key: "email", label: "邮箱", children: selectedOrder.user?.email || "未填写邮箱" },
                            {
                                key: "userId",
                                label: "用户 ID",
                                children: (
                                    <Typography.Text copyable className="break-all">
                                        {selectedOrder.userId || "--"}
                                    </Typography.Text>
                                ),
                            },
                            {
                                key: "order",
                                label: "订单号",
                                children: (
                                    <Typography.Text copyable className="break-all">
                                        {selectedOrder.merchantOrderNo}
                                    </Typography.Text>
                                ),
                            },
                            {
                                key: "trade",
                                label: "渠道交易号",
                                children: selectedOrder.providerTradeNo ? (
                                    <Typography.Text copyable className="break-all">
                                        {selectedOrder.providerTradeNo}
                                    </Typography.Text>
                                ) : (
                                    "--"
                                ),
                            },
                            { key: "product", label: "商品", children: selectedOrder.productName },
                            { key: "channel", label: "支付渠道", children: providerNames[selectedOrder.providerId] || selectedOrder.providerId },
                            { key: "amount", label: "金额 / 积分", children: `¥ ${(selectedOrder.amountFen / 100).toFixed(2)} / ${formatCredits(selectedOrder.creditsMicrocredits)} 积分` },
                            { key: "status", label: "状态", children: paymentOrderStatus[selectedOrder.status]?.label || selectedOrder.status },
                            { key: "closure", label: "关单确认", children: selectedOrder.status === "closed" ? (selectedOrder.closurePending ? "站内已关闭，渠道尚未确认；库存或限购名额保留" : "渠道已确认关闭") : "--" },
                            { key: "inventory", label: "库存核对", children: selectedOrder.inventoryOversold ? "迟到支付导致库存超售，已补记消耗并停止商品继续售卖，请核对" : "--" },
                            ...(
                                [
                                    { key: "createdAt", label: "创建时间" },
                                    { key: "expiresAt", label: "过期时间" },
                                    { key: "providerPaidAt", label: "支付时间" },
                                    { key: "creditedAt", label: "入账时间" },
                                    { key: "closedAt", label: "关闭时间" },
                                ] as const
                            ).map(({ key, label }) => ({ key, label, children: selectedOrder[key] ? formatDateTime(selectedOrder[key]!) : "--" })),
                        ]}
                    />
                )}
            </AdminDrawer>
            {canViewUserDetails ? <AdminUserDetailModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} /> : null}

            <Drawer
                title={providerDrawer ? `配置 ${providerDrawer.name}` : "配置支付渠道"}
                width={620}
                open={Boolean(providerDrawer)}
                destroyOnHidden
                onClose={() => setProviderDrawer(undefined)}
                extra={
                    <Button type="primary" loading={providerSaving} onClick={() => void saveProvider()}>
                        保存新版本
                    </Button>
                }
            >
                {providerDrawer ? (
                    <Form form={providerForm} layout="vertical" requiredMark="optional">
                        <Callout
                            className="mb-4"
                            tone={providerDrawer.pluginEnabled ? "info" : "warning"}
                            title={providerDrawer.pluginEnabled ? "密钥会加密保存，历史订单固定使用创建时的配置版本。" : "该宿主插件当前已在插件管理中停用；保存配置后仍需开放插件才能接受新订单。"}
                        />
                        <Form.Item name="enabled" label="渠道配置启用" valuePropName="checked">
                            <Switch />
                        </Form.Item>
                        <Form.Item name="closeAfterMinutes" label="未支付订单自动关闭时间（分钟）" rules={[{ required: true }, { type: "number", min: 5, max: 1440 }]}>
                            <InputNumber min={5} max={1440} precision={0} className="w-full" />
                        </Form.Item>
                        {providerDrawer.configFields.map((field) => {
                            const secretReady = Boolean(providerDrawer.secretConfigured[field.name]);
                            const rules = field.required && !secretReady ? [{ required: true, message: `请输入${field.label || field.name}` }] : undefined;
                            const placeholder = field.secret && secretReady ? configuredSecretText : field.description || undefined;
                            const input =
                                field.type === "textarea" ? (
                                    <Input.TextArea autoSize={{ minRows: 4, maxRows: 10 }} placeholder={placeholder} autoComplete="off" />
                                ) : field.type === "password" || field.secret ? (
                                    <Input.Password placeholder={placeholder} autoComplete="new-password" />
                                ) : (
                                    <Input placeholder={placeholder} />
                                );
                            return (
                                <Form.Item key={field.name} name={["values", field.name]} label={field.label || field.name} extra={field.description} rules={rules}>
                                    {input}
                                </Form.Item>
                            );
                        })}
                    </Form>
                ) : null}
            </Drawer>

            <Drawer
                title={detailRun ? `${providerNames[detailRun.providerId] || detailRun.providerId} · ${detailRun.billDate} 对账明细` : "对账明细"}
                width="min(1080px, 94vw)"
                open={Boolean(detailRun)}
                destroyOnHidden
                onClose={() => {
                    detailRequest.current?.abort();
                    setDetailReady(false);
                    setDetailRun(undefined);
                    setDetailItems([]);
                }}
            >
                {detailRun?.error ? (
                    <Callout className="mb-4" tone="error" title="对账执行失败">
                        {detailRun.error}
                    </Callout>
                ) : null}
                <AdminDataTable
                    toolbar={
                        <Select
                            className="w-44"
                            aria-label="对账结果"
                            value={detailResult}
                            onChange={(value) => {
                                setDetailResult(value);
                                if (detailRun) void openRunDetails(detailRun, 1, detailPageSize, value);
                            }}
                            options={[{ value: "all", label: "全部结果" }, { value: "abnormal", label: "仅异常" }, ...Object.entries(reconciliationResult).map(([value, item]) => ({ value, label: item.label }))]}
                        />
                    }
                    trailing={
                        <div className="flex items-center gap-2">
                            <Button loading={detailLoading} onClick={() => detailRun && void openRunDetails(detailRun)}>
                                刷新
                            </Button>
                            <span title={detailRun?.status === "running" ? "对账执行中，完成后可导出" : "导出当前账单及结果筛选下的全部明细，最多 10000 行"}>
                                <AdminExportButton
                                    label="导出明细 CSV"
                                    disabled={!detailReady || detailLoading || runningBill || detailRun?.status !== "completed" || detailTotal === 0}
                                    exportFile={() => exportAdminPaymentReconciliationItems(detailRun!.id, detailResult === "all" ? undefined : detailResult)}
                                    fileName={() => `支付对账明细-${detailRun?.providerId}-${detailRun?.billDate}-${dayjs().format("YYYYMMDD-HHmmss")}.csv`}
                                />
                            </span>
                        </div>
                    }
                    table={{ rowKey: "id", loading: detailLoading, columns: detailColumns, dataSource: detailItems, pagination: false, scroll: { x: 950 } }}
                    empty={<AdminTableEmpty title={detailRun?.status === "failed" ? "本次对账未生成明细" : "账单没有交易记录"} />}
                    footer={<PaginationBar alwaysShow current={detailPage} pageSize={detailPageSize} total={detailTotal} onChange={(page, size) => detailRun && void openRunDetails(detailRun, size !== detailPageSize ? 1 : page, size, detailResult)} />}
                />
            </Drawer>
        </AdminPageFrame>
    );
}

function formatDateTime(value: string) {
    return dayjs(value).format("YYYY-MM-DD HH:mm:ss");
}
