import { useEffect, useState } from "react";
import { App, Button, DatePicker, Descriptions, Input, Progress, Select, Skeleton, Tabs } from "antd";
import { AdminModal } from "@/pages/admin/ui/overlays";
import { ChevronLeft, ChevronRight, Search, Trash2 } from "lucide-react";
import type { Dayjs } from "dayjs";

import { formatCredits } from "@/constant/credits";
import { IconButton } from "@/pages/admin/ui/controls";
import { AdminDataTable, AdminEmpty, AdminStatusBadge, AdminTableEmpty, PaginationBar, type AdminStatusTone } from "./admin-ui";
import {
    clearAdminUserAgentHistory,
    getAdminUserDetail,
    listAdminUserAuditEvents,
    listAdminUserLedger,
    listAdminUserLoginEvents,
    listAdminUserTasks,
    type AdminAuditEvent,
    type AdminUserDetail,
    type AdminUserLedgerFilter,
    type AdminUserLedgerEntry,
    type AdminUserLoginEvent,
    type AdminUserLoginEventQuery,
    type AdminUserTask,
} from "@/services/api/auth";
import { UserLedgerRedemptionModal } from "./user-ledger-redemption-modal";
import { AdminFieldTag, AdminRecordTime } from "../ui/record";

type LoginEventFilters = Pick<AdminUserLoginEventQuery, "startAt" | "endAt" | "loginMethod" | "ip">;

export function AdminUserDetailModal({
    userId,
    onClose,
    previousUserId,
    nextUserId,
    onNavigate,
    accountKind = "user",
}: {
    userId: string | null;
    onClose: () => void;
    previousUserId?: string;
    nextUserId?: string;
    onNavigate?: (userId: string) => void;
    accountKind?: "user" | "administrator";
}) {
    const { message, modal } = App.useApp();
    const [historyRevision, setHistoryRevision] = useState(0);
    const [detail, setDetail] = useState<AdminUserDetail | null>(null);
    const [ledger, setLedger] = useState<AdminUserLedgerEntry[]>([]);
    const [redemptionSelection, setRedemptionSelection] = useState<{ userId: string; entryId: string } | null>(null);
    const [tasks, setTasks] = useState<AdminUserTask[]>([]);
    const [events, setEvents] = useState<AdminAuditEvent[]>([]);
    const [loginEvents, setLoginEvents] = useState<AdminUserLoginEvent[]>([]);
    const [loading, setLoading] = useState(false);
    const [ledgerLoading, setLedgerLoading] = useState(false);
    const [loginLoading, setLoginLoading] = useState(false);
    const [ledgerFilter, setLedgerFilter] = useState<AdminUserLedgerFilter>("all");
    const [ledgerPage, setLedgerPage] = useState(1);
    const [ledgerTotal, setLedgerTotal] = useState(0);
    const [taskPage, setTaskPage] = useState(1);
    const [taskTotal, setTaskTotal] = useState(0);
    const [auditPage, setAuditPage] = useState(1);
    const [auditTotal, setAuditTotal] = useState(0);
    const [loginPage, setLoginPage] = useState(1);
    const [loginPageSize, setLoginPageSize] = useState(20);
    const [loginTotal, setLoginTotal] = useState(0);
    const [loginDateRange, setLoginDateRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
    const [loginMethod, setLoginMethod] = useState("all");
    const [loginIP, setLoginIP] = useState("");
    const [loginFilters, setLoginFilters] = useState<LoginEventFilters>({});
    const [expandedLoginEventId, setExpandedLoginEventId] = useState("");

    useEffect(() => {
        if (!userId) return;
        let active = true;
        setLoading(true);
        setDetail(null);
        setRedemptionSelection(null);
        setLedger([]);
        setLedgerTotal(0);
        setLedgerFilter("all");
        setLedgerPage(1);
        setTaskPage(1);
        setAuditPage(1);
        setLoginPage(1);
        setLoginPageSize(20);
        setLoginDateRange(null);
        setLoginMethod("all");
        setLoginIP("");
        setLoginFilters({});
        setExpandedLoginEventId("");
        void getAdminUserDetail(userId)
            .then((nextDetail) => {
                if (active) setDetail(nextDetail);
            })
            .catch((error) => active && message.error(error instanceof Error ? error.message : "读取用户详情失败"))
            .finally(() => active && setLoading(false));
        return () => {
            active = false;
        };
    }, [historyRevision, message, userId]);

    useEffect(() => {
        if (!userId) return;
        let active = true;
        setLedgerLoading(true);
        void listAdminUserLedger(userId, { page: ledgerPage, pageSize: 20, type: ledgerFilter })
            .then((result) => {
                if (active) {
                    setLedger(result.entries);
                    setLedgerTotal(result.total);
                }
            })
            .catch((error) => {
                if (!active) return;
                setLedger([]);
                setLedgerTotal(0);
                message.error(error instanceof Error ? error.message : "读取积分流水失败");
            })
            .finally(() => active && setLedgerLoading(false));
        return () => {
            active = false;
        };
    }, [ledgerFilter, ledgerPage, message, userId]);
    useEffect(() => {
        if (!userId) return;
        let active = true;
        void listAdminUserTasks(userId, { page: taskPage, pageSize: 20 })
            .then((result) => {
                if (active) {
                    setTasks(result.tasks);
                    setTaskTotal(result.total);
                }
            })
            .catch((error) => active && message.error(error instanceof Error ? error.message : "读取任务记录失败"));
        return () => {
            active = false;
        };
    }, [message, taskPage, userId]);
    useEffect(() => {
        if (!userId) return;
        const controller = new AbortController();
        setLoginLoading(true);
        void listAdminUserLoginEvents(userId, { page: loginPage, pageSize: loginPageSize, ...loginFilters }, controller.signal)
            .then((result) => {
                if (controller.signal.aborted) return;
                setLoginEvents(result.events);
                setLoginTotal(result.total);
                if (result.total > 0 && result.events.length === 0 && loginPage > 1) setLoginPage(1);
            })
            .catch((error) => {
                if (error instanceof DOMException && error.name === "AbortError") return;
                setLoginEvents([]);
                setLoginTotal(0);
                message.error(error instanceof Error ? error.message : "读取登录环境失败");
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoginLoading(false);
            });
        return () => controller.abort();
    }, [loginFilters, loginPage, loginPageSize, message, userId]);
    useEffect(() => {
        if (!userId) return;
        let active = true;
        void listAdminUserAuditEvents(userId, { page: auditPage, pageSize: 20 })
            .then((result) => {
                if (active) {
                    setEvents(result.events);
                    setAuditTotal(result.total);
                }
            })
            .catch((error) => active && message.error(error instanceof Error ? error.message : "读取管理操作失败"));
        return () => {
            active = false;
        };
    }, [auditPage, historyRevision, message, userId]);

    function confirmClearHistory(target: AdminUserDetail) {
        modal.confirm({
            title: `清理 @${target.user.username} 的全部 Agent 历史？`,
            content: "所有 Agent 会话、消息、事件和撤销快照都将永久删除。已有画布、素材、任务和账务记录保留。若要保留历史，请改为调高运行时策略中的 Agent 历史容量。",
            okText: "永久清理",
            cancelText: "取消",
            okButtonProps: { danger: true },
            onOk: async () => {
                try {
                    const { freedBytes } = await clearAdminUserAgentHistory(target.user.id);
                    message.success(`已清理 @${target.user.username} 的 Agent 历史，释放 ${(freedBytes / 1024 ** 2).toFixed(2)} MiB`);
                    setHistoryRevision((revision) => revision + 1);
                } catch (error) {
                    message.error(error instanceof Error ? error.message : "清理 Agent 历史失败");
                    throw error;
                }
            },
        });
    }

    const draftLoginFilters = loginEventFilters(loginDateRange, loginMethod, loginIP);
    const loginFiltersActive = hasLoginEventFilters(loginFilters);
    const loginFiltersDirty = !sameLoginEventFilters(draftLoginFilters, loginFilters);

    const applyLoginFilters = () => {
        setLoginFilters(draftLoginFilters);
        setLoginPage(1);
        setExpandedLoginEventId("");
    };

    const resetLoginFilters = () => {
        setLoginDateRange(null);
        setLoginMethod("all");
        setLoginIP("");
        setLoginFilters({});
        setLoginPage(1);
        setExpandedLoginEventId("");
    };

    return (
        <AdminModal
            title={
                <div className="flex items-center justify-between gap-4">
                    <span className="min-w-0 truncate">{detail ? `${detail.user.username} · ${accountKind === "administrator" ? "管理员详情" : "用户详情"}` : accountKind === "administrator" ? "管理员详情" : "用户详情"}</span>
                    {onNavigate ? (
                        <div className="flex shrink-0 items-center gap-1">
                            <IconButton size="sm" variant="ghost" aria-label={`上一条${accountKind === "administrator" ? "管理员" : "用户"}`} disabled={!previousUserId} icon={ChevronLeft} onClick={() => previousUserId && onNavigate(previousUserId)} />
                            <IconButton size="sm" variant="ghost" aria-label={`下一条${accountKind === "administrator" ? "管理员" : "用户"}`} disabled={!nextUserId} icon={ChevronRight} onClick={() => nextUserId && onNavigate(nextUserId)} />
                        </div>
                    ) : null}
                </div>
            }
            open={Boolean(userId)}
            centered
            width="min(920px, calc(100vw - 32px))"
            onCancel={onClose}
            footer={null}
            styles={{ body: { maxHeight: "calc(100vh - 160px)", overflowY: "auto", paddingBottom: 20 } }}
        >
            {loading && !detail ? (
                <Skeleton active paragraph={{ rows: 10 }} />
            ) : detail ? (
                <Tabs
                    items={[
                        {
                            key: "overview",
                            label: "账号概览",
                            children: (
                                <div className="space-y-5">
                                    <Descriptions
                                        bordered
                                        size="small"
                                        column={{ xs: 1, sm: 2 }}
                                        items={[
                                            { key: "id", label: "用户 ID", children: <span className="break-all font-mono text-xs">{detail.user.id}</span> },
                                            { key: "registrationIp", label: "注册 IP", children: <span className="font-mono text-xs">{detail.registrationIp || "未记录"}</span> },
                                            { key: "username", label: "用户名", children: `@${detail.user.username}` },
                                            { key: "email", label: "邮箱", children: detail.user.email || "未填写" },
                                            { key: "inviter", label: "邀请人", span: 2, children: detail.inviter ? <span className="break-all">@{detail.inviter.username}</span> : "无" },
                                            { key: "remark", label: "备注", span: 2, children: <span className="whitespace-pre-wrap break-words">{detail.user.remark || "未备注"}</span> },
                                            { key: "role", label: "角色", children: detail.user.role === "admin" ? "管理员" : "普通用户" },
                                            { key: "status", label: "状态", children: <AdminStatusBadge label={detail.user.status === "active" ? "启用" : "停用"} tone={detail.user.status === "active" ? "success" : "neutral"} /> },
                                            { key: "image", label: "仅限图片积分", children: formatCredits(detail.account.imageAvailableMicrocredits || 0) },
                                            { key: "video", label: "仅限视频积分", children: formatCredits(detail.account.videoAvailableMicrocredits || 0) },
                                            { key: "available", label: "通用可用积分", children: formatCredits(detail.account.availableMicrocredits) },
                                            { key: "recharge", label: "累计充值积分", children: typeof detail.counts.rechargeMicrocredits === "number" ? formatCredits(detail.counts.rechargeMicrocredits) : "未提供" },
                                            { key: "checkin", label: "累计签到积分", children: typeof detail.counts.checkinMicrocredits === "number" ? formatCredits(detail.counts.checkinMicrocredits) : "未提供" },
                                            { key: "reserved", label: "冻结积分", children: formatCredits(detail.account.reservedMicrocredits + (detail.account.imageReservedMicrocredits || 0) + (detail.account.videoReservedMicrocredits || 0)) },
                                            { key: "created", label: "注册时间", children: formatTime(detail.user.createdAt) },
                                            { key: "login", label: "最后登录", children: formatTime(detail.user.lastLoginAt) },
                                        ]}
                                    />
                                </div>
                            ),
                        },
                        {
                            key: "ledger",
                            label: `积分流水 ${detail.counts.ledgerEntries}`,
                            children: (
                                <AdminDataTable
                                    toolbar={
                                        <Select<AdminUserLedgerFilter>
                                            aria-label="筛选积分流水"
                                            className="w-40"
                                            value={ledgerFilter}
                                            options={[
                                                { label: "全部流水", value: "all" },
                                                { label: "增加积分", value: "increase" },
                                                { label: "消耗积分", value: "consume" },
                                                { label: "管理调整", value: "admin" },
                                            ]}
                                            onChange={(value) => {
                                                setLedgerFilter(value);
                                                setLedgerPage(1);
                                            }}
                                        />
                                    }
                                    table={{
                                        rowKey: "id",
                                        size: "small",
                                        loading: ledgerLoading,
                                        dataSource: ledger,
                                        pagination: false,
                                        columns: [
                                            { title: "时间", dataIndex: "createdAt", width: 170, render: formatTime },
                                            { title: "类型", dataIndex: "type", width: 130 },
                                            { title: "变化", dataIndex: "amountMicrocredits", width: 120, align: "right", render: (value) => formatCredits(value) },
                                            {
                                                title: "说明",
                                                dataIndex: "note",
                                                render: (note: string | undefined, entry: AdminUserLedgerEntry) => {
                                                    const redemption = entry.type === "redeem" ? entry.redemption : undefined;
                                                    if (!redemption) return note || "--";
                                                    return (
                                                        <div className="min-w-0">
                                                            <div>兑换码充值</div>
                                                            {redemption.status === "available" ? (
                                                                <Button type="link" size="small" className="!h-auto !whitespace-normal !p-0 text-left font-mono" onClick={() => userId && setRedemptionSelection({ userId, entryId: entry.id })}>
                                                                    <span className="break-all">{redemption.code || `····${redemption.codeSuffix}`}</span>
                                                                </Button>
                                                            ) : (
                                                                <span className="text-xs text-foreground/50">{redemption.status === "not_recorded" ? "兑换码信息未记录" : "关联记录不可用"}</span>
                                                            )}
                                                        </div>
                                                    );
                                                },
                                            },
                                        ],
                                        scroll: { x: 720 },
                                    }}
                                    empty={<AdminTableEmpty filtered={ledgerFilter !== "all"} />}
                                    footer={<PaginationBar alwaysShow current={ledgerPage} pageSize={20} total={ledgerTotal} onChange={(page) => setLedgerPage(page)} pageSizeOptions={[20]} />}
                                />
                            ),
                        },
                        {
                            key: "tasks",
                            label: `生成任务 ${detail.counts.tasks}`,
                            children: (
                                <AdminDataTable
                                    table={{
                                        rowKey: "id",
                                        size: "small",
                                        dataSource: tasks,
                                        pagination: false,
                                        columns: [
                                            { title: "时间", dataIndex: "createdAt", width: 130, render: (value: string) => <AdminRecordTime value={value} /> },
                                            { title: "类型", dataIndex: "type", width: 150, render: (value: string) => <AdminFieldTag>{value}</AdminFieldTag> },
                                            { title: "模型", dataIndex: "model", width: 180, ellipsis: true },
                                            { title: "状态", dataIndex: "status", width: 100, render: (value) => <AdminStatusBadge label={value || "未知"} tone={taskStatusTone(value)} /> },
                                            { title: "阶段", dataIndex: "stage", ellipsis: true },
                                        ],
                                        scroll: { x: 820 },
                                    }}
                                    empty={<AdminTableEmpty />}
                                    footer={<PaginationBar alwaysShow current={taskPage} pageSize={20} total={taskTotal} onChange={(page) => setTaskPage(page)} pageSizeOptions={[20]} />}
                                />
                            ),
                        },
                        {
                            key: "login-environment",
                            label: `登录环境 ${detail.counts.loginEvents}`,
                            children: (
                                <AdminDataTable
                                    toolbar={
                                        <Input
                                            allowClear
                                            className="app-list-search"
                                            prefix={<Search className="size-4 text-foreground/40" />}
                                            value={loginIP}
                                            placeholder="搜索 IP 地址"
                                            onChange={(event) => setLoginIP(event.target.value)}
                                            onPressEnter={applyLoginFilters}
                                        />
                                    }
                                    toolbarActive={loginFiltersActive}
                                    toolbarFilters={
                                        <>
                                            <Select
                                                aria-label="登录方式"
                                                className="w-36"
                                                value={loginMethod}
                                                options={[
                                                    { label: "全部登录方式", value: "all" },
                                                    { label: "邮箱注册", value: "email_register" },
                                                    { label: "密码登录", value: "password" },
                                                    { label: "Linux.do", value: "linuxdo" },
                                                ]}
                                                onChange={setLoginMethod}
                                            />
                                            <DatePicker.RangePicker showTime value={loginDateRange} format="YYYY-MM-DD HH:mm:ss" placeholder={["开始时间", "结束时间"]} onChange={setLoginDateRange} />
                                        </>
                                    }
                                    trailing={
                                        <div className="flex items-center gap-2">
                                            {loginFiltersDirty ? <span className="text-xs text-foreground/45">请先查询以应用筛选条件</span> : null}
                                            <Button type="text" disabled={!loginFiltersActive && !loginFiltersDirty} onClick={resetLoginFilters}>
                                                重置
                                            </Button>
                                            <Button loading={loginLoading} onClick={applyLoginFilters}>
                                                查询
                                            </Button>
                                        </div>
                                    }
                                    table={{
                                        rowKey: "id",
                                        size: "small",
                                        loading: loginLoading,
                                        dataSource: loginEvents,
                                        pagination: false,
                                        tableLayout: "fixed",
                                        columns: [
                                            { title: "事件时间", dataIndex: "createdAt", width: 170, render: formatTime },
                                            { title: "事件", width: 100, render: (_, event) => (event.event === "logout" ? "主动退出" : event.source === "registration" ? "注册登录" : "登录") },
                                            { title: "结果", width: 85, render: (_, event) => <AdminStatusBadge tone={event.result === "failed" ? "error" : "success"} label={event.result === "failed" ? "失败" : "成功"} /> },
                                            { title: "登录方式", dataIndex: "loginMethod", width: 105, render: loginMethodLabel },
                                            {
                                                title: "IP 地址",
                                                dataIndex: "ipAddress",
                                                width: 145,
                                                ellipsis: true,
                                                render: (value) => (
                                                    <span className="font-mono text-xs" title={fallbackText(value)}>
                                                        {fallbackText(value)}
                                                    </span>
                                                ),
                                            },
                                            { title: "设备", dataIndex: "deviceType", width: 85, render: fallbackText },
                                            { title: "操作系统", width: 145, ellipsis: true, render: (_, event) => environmentName(event.os, event.osVersion) },
                                            { title: "浏览器", width: 150, ellipsis: true, render: (_, event) => environmentName(event.browser, event.browserVersion) },
                                            {
                                                title: "操作",
                                                width: 100,
                                                fixed: "right",
                                                render: (_, event) => (
                                                    <Button type="link" size="small" onClick={() => setExpandedLoginEventId((current) => (current === event.id ? "" : event.id))}>
                                                        {expandedLoginEventId === event.id ? "收起" : "查看详情"}
                                                    </Button>
                                                ),
                                            },
                                        ],
                                        expandable: {
                                            showExpandColumn: false,
                                            expandedRowKeys: expandedLoginEventId ? [expandedLoginEventId] : [],
                                            expandedRowRender: (event) => <LoginEventDetails event={event} />,
                                            onExpand: (expanded, event) => setExpandedLoginEventId(expanded ? event.id : ""),
                                        },
                                        scroll: { x: 1085 },
                                    }}
                                    empty={<AdminTableEmpty filtered={loginFiltersActive} title="没有登录环境记录" />}
                                    footer={
                                        <PaginationBar
                                            alwaysShow
                                            current={loginPage}
                                            pageSize={loginPageSize}
                                            total={loginTotal}
                                            onChange={(page, pageSize) => {
                                                setLoginPage(pageSize !== loginPageSize ? 1 : page);
                                                setLoginPageSize(pageSize);
                                                setExpandedLoginEventId("");
                                            }}
                                        />
                                    }
                                />
                            ),
                        },
                        {
                            key: "audit",
                            label: `管理操作 ${detail.counts.auditEvents}`,
                            children: (
                                <AdminDataTable
                                    table={{
                                        rowKey: "id",
                                        size: "small",
                                        dataSource: events,
                                        pagination: false,
                                        columns: [
                                            { title: "时间", dataIndex: "createdAt", width: 130, render: (value: string) => <AdminRecordTime value={value} /> },
                                            { title: "管理员", dataIndex: "actorUserId", width: 160, ellipsis: true },
                                            { title: "动作", dataIndex: "action", width: 160, render: (value: string) => <AdminFieldTag>{value}</AdminFieldTag> },
                                            { title: "摘要", dataIndex: "summary", ellipsis: true },
                                        ],
                                        scroll: { x: 720 },
                                    }}
                                    empty={<AdminTableEmpty />}
                                    footer={<PaginationBar alwaysShow current={auditPage} pageSize={20} total={auditTotal} onChange={(page) => setAuditPage(page)} pageSizeOptions={[20]} />}
                                />
                            ),
                        },
                        {
                            key: "resource-quota",
                            label: "资源与配额占用",
                            children: (
                                <div>
                                    <div className="mb-3 text-sm font-medium">资源与配额占用</div>
                                    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                                        {quotaUsageItems(detail).map((item) => (
                                            <div key={item.label}>
                                                <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                                                    <span className="text-foreground/60">{item.label}</span>
                                                    <span className="shrink-0 tabular-nums text-foreground/75">{item.display}</span>
                                                </div>
                                                <Progress percent={Math.min(100, item.limit > 0 ? Math.round((item.value / item.limit) * 100) : 0)} size="small" showInfo={false} status={item.value >= item.limit ? "exception" : "normal"} />
                                                {item.agentHistory && item.value > 0 ? (
                                                    <Button danger size="small" icon={<Trash2 size={14} />} onClick={() => confirmClearHistory(detail)}>
                                                        清理 Agent 历史
                                                    </Button>
                                                ) : null}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ),
                        },
                    ]}
                />
            ) : (
                <AdminEmpty size="compact" title="没有用户详情" />
            )}
            {userId && redemptionSelection?.userId === userId ? <UserLedgerRedemptionModal key={`${userId}:${redemptionSelection.entryId}`} userId={userId} entryId={redemptionSelection.entryId} onClose={() => setRedemptionSelection(null)} /> : null}
        </AdminModal>
    );
}

function LoginEventDetails({ event }: { event: AdminUserLoginEvent }) {
    return (
        <Descriptions
            bordered
            size="small"
            column={{ xs: 1, sm: 2 }}
            items={[
                { key: "createdAt", label: "事件时间", children: formatTime(event.createdAt) },
                { key: "event", label: "事件", children: event.event === "logout" ? "主动退出" : event.source === "registration" ? "注册登录" : "登录" },
                { key: "result", label: "结果", children: event.result === "failed" ? "失败" : "成功" },
                { key: "loginMethod", label: "登录方式", children: loginMethodLabel(event.loginMethod) },
                { key: "ipAddress", label: "IP 地址", children: <span className="font-mono text-xs">{fallbackText(event.ipAddress)}</span> },
                { key: "deviceType", label: "设备", children: fallbackText(event.deviceType) },
                { key: "os", label: "操作系统", children: environmentName(event.os, event.osVersion) },
                { key: "browser", label: "浏览器", children: environmentName(event.browser, event.browserVersion) },
                { key: "userAgent", label: "User-Agent", span: 2, children: <span className="break-all font-mono text-xs">{fallbackText(event.userAgent)}</span> },
            ]}
        />
    );
}

function loginEventFilters(dateRange: [Dayjs | null, Dayjs | null] | null, method: string, ip: string): LoginEventFilters {
    return {
        startAt: dateRange?.[0]?.toISOString(),
        endAt: dateRange?.[1]?.toISOString(),
        loginMethod: method === "all" ? undefined : method,
        ip: ip.trim() || undefined,
    };
}

function hasLoginEventFilters(filters: LoginEventFilters) {
    return Boolean(filters.startAt || filters.endAt || filters.loginMethod || filters.ip);
}

function sameLoginEventFilters(left: LoginEventFilters, right: LoginEventFilters) {
    return left.startAt === right.startAt && left.endAt === right.endAt && left.loginMethod === right.loginMethod && left.ip === right.ip;
}

function formatTime(value?: string) {
    return value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "--";
}

function fallbackText(value?: string) {
    return value || "--";
}

function environmentName(name?: string, version?: string) {
    return [name, version].filter(Boolean).join(" ") || "--";
}

function loginMethodLabel(value?: string) {
    return ({ email_register: "邮箱注册", password: "密码", email: "邮箱验证码", sms: "短信验证码", linuxdo: "Linux.do", verification: "验证码", unknown: "未记录" } as Record<string, string>)[value || ""] || value || "--";
}

function taskStatusTone(value?: string): AdminStatusTone {
    const normalized = String(value || "").toLowerCase();
    if (["completed", "succeeded", "success", "done"].includes(normalized)) return "success";
    if (["failed", "error", "cancelled", "canceled"].includes(normalized)) return "error";
    if (["running", "processing", "pending", "queued"].includes(normalized)) return "warning";
    return "neutral";
}

function quotaUsageItems(detail: AdminUserDetail) {
    const structuredBytes = detail.storageUsage.assetBytes + detail.storageUsage.canvasBytes;
    const bytes = (value: number) => (value >= 1024 ** 3 ? `${(value / 1024 ** 3).toFixed(2)} GB` : `${(value / 1024 ** 2).toFixed(1)} MB`);
    const number = (value: number) => new Intl.NumberFormat("zh-CN").format(value);
    return [
        // 文件容量采用全局默认与用户逐项覆盖。
        {
            label: detail.storageCapacity?.overLimit ? "资源与附件（超额）" : "资源与附件",
            value: detail.storedFileBytes,
            limit: detail.storageCapacity?.totalBytes ?? detail.quota.storedFileGB * 1024 ** 3,
            display: `${bytes(detail.storedFileBytes)} / ${bytes(detail.storageCapacity?.totalBytes ?? detail.quota.storedFileGB * 1024 ** 3)}`,
        },
        { label: "今日上传（UTC）", value: detail.dailyUploadBytes, limit: detail.quota.dailyUploadMB * 1024 ** 2, display: `${bytes(detail.dailyUploadBytes)} / ${detail.quota.dailyUploadMB} MB` },
        { label: "画布与素材数据", value: structuredBytes, limit: detail.quota.structuredDataMB * 1024 ** 2, display: `${bytes(structuredBytes)} / ${detail.quota.structuredDataMB} MB` },
        { label: "任务与请求日志数据", value: detail.storageUsage.taskBytes, limit: detail.quota.taskDataGB * 1024 ** 3, display: `${bytes(detail.storageUsage.taskBytes)} / ${detail.quota.taskDataGB} GB` },
        {
            agentHistory: true,
            label: "Agent 会话与撤销历史",
            value: detail.storageUsage.agentBytes,
            limit: detail.storageUsage.agentLimitBytes,
            display: `${(detail.storageUsage.agentBytes / 1024 ** 2).toFixed(2)} / ${detail.storageUsage.agentLimitBytes / 1024 ** 2} MiB`,
        },
        { label: "MCP 配额占用", value: detail.storageUsage.mcpBytes, limit: detail.storageUsage.mcpLimitBytes, display: `${bytes(detail.storageUsage.mcpBytes)} / ${bytes(detail.storageUsage.mcpLimitBytes)}` },
        { label: "素材数量", value: detail.storageUsage.assetCount, limit: detail.quota.assetCount, display: `${number(detail.storageUsage.assetCount)} / ${number(detail.quota.assetCount)}` },
        { label: "画布数量", value: detail.storageUsage.canvasCount, limit: detail.quota.canvasCount, display: `${number(detail.storageUsage.canvasCount)} / ${number(detail.quota.canvasCount)}` },
        { label: "任务历史数量", value: detail.storageUsage.taskCount, limit: detail.quota.taskCount, display: `${number(detail.storageUsage.taskCount)} / ${number(detail.quota.taskCount)}` },
        { label: "上游请求日志数量", value: detail.storageUsage.apiCallCount, limit: detail.quota.apiCallLogCount, display: `${number(detail.storageUsage.apiCallCount)} / ${number(detail.quota.apiCallLogCount)}` },
    ];
}
