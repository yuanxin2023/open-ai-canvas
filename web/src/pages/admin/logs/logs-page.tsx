import { Alert, App, Button, DatePicker, Dropdown, Input, Segmented } from "antd";
import { AdminModal } from "@/pages/admin/ui/overlays";
import dayjs, { type Dayjs } from "dayjs";
import { IconButton } from "@/pages/admin/ui/controls";
import type { MenuProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CalendarDays, ChevronDown, Download, Eye, Play, RefreshCw, Search } from "lucide-react";
import { saveAs } from "file-saver";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";

import { PaginationBar } from "@/pages/admin/components/admin-ui";
import { MediaPreview } from "@/components/media-preview";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { batchRecoverAdminApiLogs, exportAdminApiLogs, listAdminApiLogs, type ApiCallLog } from "@/services/api/auth";
import { useUserStore } from "@/stores/use-user-store";
import { ApiLogDetailModal } from "../components/api-log-detail-drawer";
import { mediaDeliverySummary } from "@/lib/generation-task-display";
import { AdminPageFrame } from "../components/admin-shell";
import { AdminBatchBar, AdminDataTable, AdminExportButton, AdminTableEmpty } from "../components/admin-ui";
import { AdminTooltip } from "../ui/controls";
import { downloadLogMedia, getLogColumns } from "./log-columns";
import { LogFilterField, LogToolbar } from "./log-toolbar";
import { capabilityText, normalizeLogView, readLogViewPreference, videoRecoveryAvailable, writeLogViewPreference } from "./log-view";
import "./logs-page.css";
import "./logs-header.css";
import { Select } from "@/components/ui/base/select";
import { useAdminContext } from "../admin-context";
import { useAdminUserOptions } from "../components/use-admin-user-options";

// 后端单次查询最多覆盖 366 天（含首尾），超出时服务端会静默截断，所以在界面上直接拒绝。
const MAX_RANGE_DAYS = 366;
const SELECTION_WIDTH = 36;

const autoRefreshIntervals = [30, 60, 120] as const;
type AutoRefreshInterval = (typeof autoRefreshIntervals)[number];
type AutoRefreshPreference = { enabled: boolean; intervalSeconds: AutoRefreshInterval };

const defaultAutoRefreshPreference: AutoRefreshPreference = { enabled: false, intervalSeconds: 60 };

export default function LogsPage() {
    const { message, modal } = App.useApp();
    const { references } = useAdminContext();
    const currentUserId = useUserStore((state) => state.user?.id);
    const [searchParams, setSearchParams] = useSearchParams();
    const keyword = searchParams.get("filter") || "";
    const view = normalizeLogView(searchParams.get("view") ?? readLogViewPreference(currentUserId));
    const status = normalizeStatus(searchParams.get("status"));
    const recordType = searchParams.get("recordType") === "download" ? "download" : searchParams.get("recordType") === "all" ? "all" : "request";
    const capability = normalizeCapability(searchParams.get("capability"));
    const fromDay = normalizeDay(searchParams.get("from"));
    const toDay = normalizeDay(searchParams.get("to"));
    const userId = searchParams.get("userId") || "";
    const modelFilter = searchParams.get("model") || "";
    const channelId = searchParams.get("channelId") || "";
    const page = positiveInt(searchParams.get("page"), 1);
    const pageSize = normalizePageSize(searchParams.get("pageSize"));
    const [keywordDraft, setKeywordDraft] = useState(keyword);
    const debouncedKeywordDraft = useDebouncedValue(keywordDraft);
    const userOptions = useAdminUserOptions(userId || undefined);
    const channelOptions = useMemo(() => references.channels.map((channel) => ({ value: channel.id, label: channel.name })), [references.channels]);
    const modelOptions = useMemo(() => {
        const names = new Set<string>();
        references.channels.forEach((channel) => channel.models?.forEach((name) => names.add(name)));
        if (modelFilter) names.add(modelFilter);
        return [...names].sort().map((name) => ({ value: name, label: name }));
    }, [modelFilter, references.channels]);
    // 服务端按 UTC 自然日截取（含结束日）。未显式选择时不提交，由服务端取近 30 个 UTC 日，
    // 界面同时按 UTC 日历显示这个默认范围，保证看到的范围与实际查询一致。
    const defaultRange = useMemo(utcDefaultRange, []);
    const explicitRange = Boolean(fromDay && toDay);
    const rangeParams = explicitRange ? { from: fromDay, to: toDay } : {};
    const queryFilters = {
        recordType,
        capability: capability === "all" ? undefined : capability,
        keyword: keyword || undefined,
        status: status === "all" ? undefined : status,
        userId: userId || undefined,
        model: modelFilter || undefined,
        channelId: channelId || undefined,
        ...rangeParams,
    } as const;
    const [logs, setLogs] = useState<ApiCallLog[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [retry, setRetry] = useState(0);
    const [autoRefresh, setAutoRefresh] = useState<AutoRefreshPreference>(() => readAutoRefreshPreference(currentUserId));
    const [countdown, setCountdown] = useState<number>(autoRefresh.intervalSeconds);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [detailLogId, setDetailLogId] = useState<string | null>(null);
    const [batchRecovering, setBatchRecovering] = useState(false);
    const [previewLog, setPreviewLog] = useState<ApiCallLog | null>(null);
    const mediaPreview = previewLog?.mediaPreviewUrl && previewLog.mediaPreviewKind ? { url: previewLog.mediaPreviewUrl, kind: previewLog.mediaPreviewKind, title: `${capabilityText(previewLog.capability)}结果` } : null;
    const requestSequence = useRef(0);
    const searchParamsRef = useRef(searchParams);
    const pendingKeywordUrlRef = useRef<string | null>(null);
    const skipKeywordUrlCommitRef = useRef(false);

    useEffect(() => {
        writeLogViewPreference(currentUserId, view);
    }, [currentUserId, view]);

    useEffect(() => {
        const preference = readAutoRefreshPreference(currentUserId);
        setAutoRefresh(preference);
        setCountdown(preference.intervalSeconds);
    }, [currentUserId]);

    useEffect(() => {
        searchParamsRef.current = searchParams;
    }, [searchParams]);

    const updateUrl = useCallback(
        (patch: Record<string, string | number>, replace = false) => {
            setSearchParams(
                (current) => {
                    const next = new URLSearchParams(searchParamsRef.current || current);
                    Object.entries(patch).forEach(([key, value]) => {
                        const isDefault =
                            value === "" || (key === "status" && value === "all") || (key === "recordType" && value === "request") || (key === "capability" && value === "all") || (key === "page" && value === 1) || (key === "pageSize" && value === 20);
                        if (isDefault) next.delete(key);
                        else next.set(key, String(value));
                    });
                    searchParamsRef.current = next;
                    return next;
                },
                { replace },
            );
        },
        [setSearchParams],
    );

    useEffect(() => {
        if (pendingKeywordUrlRef.current === keyword) {
            pendingKeywordUrlRef.current = null;
            return;
        }
        pendingKeywordUrlRef.current = null;
        skipKeywordUrlCommitRef.current = true;
        setKeywordDraft(keyword);
    }, [keyword]);

    useEffect(() => {
        if (skipKeywordUrlCommitRef.current) {
            skipKeywordUrlCommitRef.current = false;
            return;
        }
        if (debouncedKeywordDraft === keyword) return;
        pendingKeywordUrlRef.current = debouncedKeywordDraft;
        updateUrl({ filter: debouncedKeywordDraft, page: 1 }, true);
    }, [debouncedKeywordDraft, keyword, updateUrl]);

    const rangeLabel = explicitRange ? `${fromDay} 至 ${toDay}` : "近 30 天";
    const activeFilters = [
        { key: "from", label: explicitRange && `日期：${rangeLabel}` },
        { key: "userId", label: userId && `用户：${userOptions.options.find((option) => option.value === userId)?.label ?? userId}` },
        { key: "model", label: modelFilter && `模型：${modelFilter}` },
        { key: "channelId", label: channelId && `渠道：${channelOptions.find((option) => option.value === channelId)?.label ?? channelId}` },
        { key: "recordType", label: recordType !== "request" && `类型：${recordType === "download" ? "仅下载" : "全部明细"}` },
        { key: "capability", label: capability !== "all" && `能力：${capabilityText(capability)}` },
        { key: "status", label: status !== "all" && `结果：${status === "succeeded" ? "成功" : "失败"}` },
    ].flatMap(({ key, label }) => (label ? [{ key, label, onRemove: () => updateUrl(key === "from" ? { from: "", to: "", page: 1 } : { [key]: "", page: 1 }) }] : []));
    const hasFilters = Boolean(keyword || activeFilters.length);
    const resetFilters = () => {
        setKeywordDraft("");
        updateUrl({ filter: "", status: "all", recordType: "request", capability: "all", from: "", to: "", userId: "", model: "", channelId: "", page: 1 });
    };

    useEffect(() => {
        const sequence = ++requestSequence.current;
        setLoading(true);
        setLoadError("");
        setLogs([]);
        setTotal(0);
        setSelectedIds([]);
        void listAdminApiLogs({ ...queryFilters, page, pageSize })
            .then((result) => {
                if (sequence !== requestSequence.current) return;
                setLogs(result.logs);
                setTotal(result.total);
                setSelectedIds([]);
                if (result.total > 0 && result.logs.length === 0 && page > 1) updateUrl({ page: 1 }, true);
            })
            .catch((error) => {
                if (sequence !== requestSequence.current) return;
                const text = error instanceof Error ? error.message : "读取请求明细失败";
                setLoadError(text);
                message.error(text);
            })
            .finally(() => sequence === requestSequence.current && setLoading(false));
        return () => {
            requestSequence.current += 1;
        };
    }, [keyword, status, recordType, capability, fromDay, toDay, userId, modelFilter, channelId, currentUserId, page, pageSize, retry, updateUrl]);

    useEffect(() => {
        setCountdown(autoRefresh.intervalSeconds);
        if (!autoRefresh.enabled || loading) return;

        const deadline = Date.now() + autoRefresh.intervalSeconds * 1_000;
        const timer = window.setInterval(() => {
            const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1_000));
            setCountdown(remaining);
            if (remaining > 0) return;
            window.clearInterval(timer);
            setRetry((value) => value + 1);
        }, 1_000);

        return () => window.clearInterval(timer);
    }, [autoRefresh, loading, keyword, status, recordType, capability, fromDay, toDay, userId, modelFilter, channelId, currentUserId, page, pageSize, retry]);

    const updateAutoRefresh = (preference: AutoRefreshPreference) => {
        setAutoRefresh(preference);
        setCountdown(preference.intervalSeconds);
        writeAutoRefreshPreference(currentUserId, preference);
    };

    const handleAutoRefreshMenu: MenuProps["onClick"] = ({ key }) => {
        if (key === "enabled") {
            updateAutoRefresh({ ...autoRefresh, enabled: !autoRefresh.enabled });
            return;
        }
        const intervalSeconds = Number(key);
        if (!isAutoRefreshInterval(intervalSeconds)) return;
        updateAutoRefresh({ enabled: true, intervalSeconds });
    };

    const autoRefreshMenuItems: MenuProps["items"] = [{ key: "enabled", label: "启用自动刷新" }, { type: "divider" }, ...autoRefreshIntervals.map((seconds) => ({ key: String(seconds), label: `${seconds} 秒` }))];

    const columns = useMemo(() => {
        const definitions = getLogColumns(view, setDetailLogId, setPreviewLog);
        const flexibleWidth = definitions.reduce((total, column) => total + column.width, 0);
        return definitions.map((column) => ({
            ...column,
            ellipsis: true,
            width: `${(column.width / flexibleWidth) * 100}%`,
        }));
    }, [view]);

    const applyDateRange = (start: Dayjs | null, end: Dayjs | null) => {
        if (start && end && end.diff(start, "day") + 1 > MAX_RANGE_DAYS) {
            message.warning(`单次最多查询 ${MAX_RANGE_DAYS} 天，请缩小日期范围`);
            return;
        }
        updateUrl({ from: start && end ? start.format("YYYY-MM-DD") : "", to: start && end ? end.format("YYYY-MM-DD") : "", page: 1 });
    };

    const runBatchRecovery = async () => {
        const selectedLogs = logs.filter((log) => selectedIds.includes(log.id));
        const videoIds = selectedLogs.filter(videoRecoveryAvailable).map((log) => log.id);
        const skipped = selectedIds.length - videoIds.length;
        if (videoIds.length === 0) {
            message.info("所选记录中没有可恢复的失败视频任务");
            return;
        }
        setBatchRecovering(true);
        try {
            const result = await batchRecoverAdminApiLogs(videoIds);
            const totalSkipped = skipped + result.skipped;
            modal.info({
                title: "批量恢复处理结果",
                width: 560,
                content: (
                    <div className="max-h-[50vh] space-y-2 overflow-auto">
                        <div className="mb-3">
                            成功 {result.success} 条，失败 {result.failed} 条，跳过 {totalSkipped} 条
                        </div>
                        {result.items.map((item) => (
                            <div key={item.logId} className="rounded border border-border/70 px-3 py-2 text-xs">
                                <div className="font-mono">{item.logId}</div>
                                <div>{item.recovered ? "成功" : item.error?.startsWith("跳过") ? item.error : item.providerStatus ? `仍在生成中（${item.providerStatus}）` : `失败：${item.error || "未恢复"}`}</div>
                            </div>
                        ))}
                    </div>
                ),
            });
            if (result.success > 0) window.dispatchEvent(new CustomEvent("wallet:updated"));
            setRetry((value) => value + 1);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "批量恢复失败");
        } finally {
            setBatchRecovering(false);
        }
    };

    return (
        <AdminPageFrame
            className="admin-log-page"
            title="请求明细"
            description={
                <>
                    <span className="admin-log-range" title={`按 UTC 自然日查询，${explicitRange ? rangeLabel : `${defaultRange.from} 至 ${defaultRange.to}`}`}>
                        <CalendarDays className="size-3.5" aria-hidden="true" />
                        {rangeLabel}
                    </span>
                    <span className="admin-log-total" role="status">
                        {loading || keyword !== debouncedKeywordDraft ? "读取中…" : loadError ? "读取失败" : `${total.toLocaleString("zh-CN")} 条记录`}
                    </span>
                </>
            }
            actions={
                <div className="admin-log-commands">
                    <AdminTooltip title="刷新列表" placement="bottom">
                        <Button type="text" aria-label="刷新列表" icon={<RefreshCw className="size-4" />} loading={loading} onClick={() => setRetry((value) => value + 1)} />
                    </AdminTooltip>
                    <Dropdown
                        trigger={["click"]}
                        placement="bottomRight"
                        menu={{
                            items: autoRefreshMenuItems,
                            selectable: true,
                            multiple: true,
                            selectedKeys: [String(autoRefresh.intervalSeconds), ...(autoRefresh.enabled ? ["enabled"] : [])],
                            onClick: handleAutoRefreshMenu,
                        }}
                    >
                        <Button icon={<RefreshCw className="size-4" />} aria-label={autoRefresh.enabled ? `自动刷新已开启，${countdown} 秒后刷新` : "设置自动刷新"}>
                            {autoRefresh.enabled ? `自动刷新：${countdown} 秒` : "自动刷新"}
                            <ChevronDown className="size-3.5" aria-hidden="true" />
                        </Button>
                    </Dropdown>
                    <AdminExportButton
                        exportFile={() => exportAdminApiLogs(queryFilters)}
                        fileName={() => `请求明细-${new Date().toISOString().slice(0, 10)}.csv`}
                        label="导出"
                        title="导出当前筛选"
                        aria-label="导出当前筛选"
                        successMessage="已按当前筛选导出请求明细"
                        errorMessage="导出请求明细失败"
                    />
                </div>
            }
        >
            {loadError ? (
                <Alert
                    type="error"
                    showIcon
                    title="请求明细读取失败"
                    description={loadError}
                    action={
                        <Button size="small" onClick={() => setRetry((value) => value + 1)}>
                            重试
                        </Button>
                    }
                />
            ) : null}
            <LogToolbar view={view} onViewChange={(value) => updateUrl({ view: value })} keyword={keywordDraft} onSearch={setKeywordDraft} activeFilters={activeFilters} onReset={resetFilters}>
                <LogFilterField label="请求日期（UTC）">
                    <DatePicker.RangePicker
                        aria-label="请求日期范围"
                        value={explicitRange ? [dayjs(fromDay), dayjs(toDay)] : [dayjs(defaultRange.from), dayjs(defaultRange.to)]}
                        placeholder={["开始日期", "结束日期"]}
                        disabledDate={(day) => day.format("YYYY-MM-DD") > defaultRange.to}
                        onChange={(dates) => applyDateRange(dates?.[0] || null, dates?.[1] || null)}
                    />
                </LogFilterField>
                <LogFilterField label="用户">
                    <Select
                        ariaLabel="按用户筛选"
                        allowClear
                        showSearch
                        filterOption={false}
                        placeholder="全部用户"
                        loading={userOptions.searching}
                        value={userId || undefined}
                        options={userOptions.options}
                        onSearch={userOptions.onSearch}
                        onChange={(value) => updateUrl({ userId: value || "", page: 1 })}
                    />
                </LogFilterField>
                <LogFilterField label="模型">
                    <Select ariaLabel="按模型筛选" allowClear showSearch optionFilterProp="label" placeholder="全部模型" value={modelFilter || undefined} options={modelOptions} onChange={(value) => updateUrl({ model: value || "", page: 1 })} />
                </LogFilterField>
                <LogFilterField label="渠道">
                    <Select ariaLabel="按渠道筛选" allowClear showSearch optionFilterProp="label" placeholder="全部渠道" value={channelId || undefined} options={channelOptions} onChange={(value) => updateUrl({ channelId: value || "", page: 1 })} />
                </LogFilterField>
                <LogFilterField label="明细类型">
                    <Select
                        ariaLabel="明细类型"
                        value={recordType}
                        onChange={(value) => updateUrl({ recordType: value, page: 1 })}
                        options={[
                            { label: "仅请求", value: "request" },
                            { label: "仅下载", value: "download" },
                            { label: "全部明细", value: "all" },
                        ]}
                    />
                </LogFilterField>
                <LogFilterField label="能力类型">
                    <Select
                        ariaLabel="能力类型"
                        value={capability}
                        onChange={(value) => updateUrl({ capability: value, page: 1 })}
                        options={[
                            { label: "全部能力", value: "all" },
                            { label: "文本", value: "text" },
                            { label: "图片", value: "image" },
                            { label: "视频", value: "video" },
                            { label: "音频", value: "audio" },
                        ]}
                    />
                </LogFilterField>
                <LogFilterField label="请求结果">
                    <Select
                        ariaLabel="请求结果"
                        value={status}
                        onChange={(value) => updateUrl({ status: value, page: 1 })}
                        options={[
                            { label: "全部结果", value: "all" },
                            { label: "成功", value: "succeeded" },
                            { label: "失败", value: "failed" },
                        ]}
                    />
                </LogFilterField>
            </LogToolbar>
            <AdminDataTable
                className="admin-request-logs"
                onReset={resetFilters}
                batchActions={
                    <AdminBatchBar count={selectedIds.length} onClear={() => setSelectedIds([])}>
                        <Button size="small" icon={<RefreshCw className="size-3.5" />} loading={batchRecovering} onClick={() => void runBatchRecovery()}>
                            批量恢复
                        </Button>
                        <AdminExportButton
                            type="primary"
                            size="small"
                            exportFile={() => exportAdminApiLogs({ recordType, ids: selectedIds })}
                            fileName={() => `请求明细-已选${selectedIds.length}条.csv`}
                            label="导出已选"
                            successMessage={`已导出选中的 ${selectedIds.length} 条请求明细`}
                            errorMessage="导出请求明细失败"
                        />
                    </AdminBatchBar>
                }
                skeletonColumns={columns.length + 1}
                table={{
                    className: "app-data-table",
                    size: "small",
                    rowKey: "id",
                    loading,
                    rowSelection: { columnWidth: SELECTION_WIDTH, selectedRowKeys: selectedIds, preserveSelectedRowKeys: false, onChange: (keys) => setSelectedIds(keys.map(String)) },
                    onRow: (log) => ({
                        onClick: (event) => {
                            if ((event.target as HTMLElement).closest("button,a,input,.ant-checkbox-wrapper")) return;
                            setDetailLogId(log.id);
                        },
                        className: "admin-table-clickable-row",
                    }),
                    columns,
                    tableLayout: "fixed",
                    dataSource: logs,
                    pagination: false,
                }}
                empty={loadError ? <span role="status">数据暂不可用，请重试</span> : <AdminTableEmpty filtered={hasFilters} />}
                footer={<PaginationBar alwaysShow current={page} pageSize={pageSize} total={total} onChange={(nextPage, nextSize) => updateUrl({ page: nextSize !== pageSize ? 1 : nextPage, pageSize: nextSize })} />}
            />
            <ApiLogDetailModal logId={detailLogId} onClose={() => setDetailLogId(null)} onLogUpdated={(next) => setLogs((items) => items.map((item) => (item.id === next.id ? next : item)))} />
            <AdminModal
                title={mediaPreview?.title || "媒体预览"}
                open={Boolean(mediaPreview)}
                width={880}
                onCancel={() => setPreviewLog(null)}
                footer={
                    mediaPreview ? (
                        <Button icon={<Download className="size-4" />} onClick={() => downloadLogMedia(mediaPreview.url, mediaPreview.kind)}>
                            下载原文件
                        </Button>
                    ) : null
                }
            >
                {mediaPreview ? (
                    <MediaPreview
                        src={mediaPreview.url}
                        kind={mediaPreview.kind}
                        alt={mediaPreview.title}
                        controls={mediaPreview.kind === "video"}
                        className="max-h-[72vh] w-full bg-black object-contain"
                        fallbackClassName="min-h-[360px] rounded-lg bg-black/90 text-white/55"
                    />
                ) : null}
            </AdminModal>
        </AdminPageFrame>
    );
}

function LogUserCell({ log }: { log: ApiCallLog }) {
    const label = log.userDisplayName || log.userAccount || "未知用户";
    return (
        <div className="min-w-0">
            <div className="truncate font-medium text-foreground/85" title={label}>
                {label}
            </div>
            {log.userAccount && log.userAccount !== label ? (
                <div className="truncate text-xs text-foreground/45" title={`@${log.userAccount}`}>
                    @{log.userAccount}
                </div>
            ) : null}
            {log.userRemark ? (
                <div className="truncate text-xs text-foreground/55" title={log.userRemark}>
                    备注：{log.userRemark}
                </div>
            ) : null}
        </div>
    );
}

function positiveInt(value: string | null, fallback: number) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
function normalizePageSize(value: string | null) {
    const parsed = positiveInt(value, 20);
    return [20, 50, 100].includes(parsed) ? parsed : 20;
}
function normalizeCapability(value: string | null): "all" | "text" | "image" | "video" | "audio" {
    return value === "text" || value === "image" || value === "video" || value === "audio" ? value : "all";
}
function normalizeDay(value: string | null) {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
    const parsed = dayjs(value);
    return parsed.isValid() && parsed.format("YYYY-MM-DD") === value ? value : "";
}
// 与后端默认一致：结束于当前 UTC 日，含首尾共 30 天。
function utcDefaultRange() {
    const today = new Date();
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 29));
    return { from: start.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) };
}
function normalizeStatus(value: string | null): "all" | "succeeded" | "failed" {
    return value === "succeeded" || value === "failed" ? value : "all";
}
function isAutoRefreshInterval(value: number): value is AutoRefreshInterval {
    return autoRefreshIntervals.some((interval) => interval === value);
}
function autoRefreshStorageKey(userId: string) {
    return `admin-console:${encodeURIComponent(userId)}:api-log-auto-refresh`;
}
function readAutoRefreshPreference(userId?: string): AutoRefreshPreference {
    if (!userId || typeof window === "undefined") return { ...defaultAutoRefreshPreference };
    try {
        const saved = JSON.parse(window.localStorage.getItem(autoRefreshStorageKey(userId)) || "null") as Partial<AutoRefreshPreference> | null;
        const intervalSeconds = Number(saved?.intervalSeconds);
        return {
            enabled: saved?.enabled === true,
            intervalSeconds: isAutoRefreshInterval(intervalSeconds) ? intervalSeconds : defaultAutoRefreshPreference.intervalSeconds,
        };
    } catch (error) {
        console.warn("无法读取请求明细自动刷新偏好，使用默认设置", error);
        return { ...defaultAutoRefreshPreference };
    }
}
function writeAutoRefreshPreference(userId: string | undefined, preference: AutoRefreshPreference) {
    if (!userId) return;
    try {
        window.localStorage.setItem(autoRefreshStorageKey(userId), JSON.stringify(preference));
    } catch (error) {
        console.warn("自动刷新设置已更新，但无法保存偏好", error);
    }
}
