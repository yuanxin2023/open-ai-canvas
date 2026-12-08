import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, App, Button, Descriptions, Input, Skeleton, Tabs, Typography } from "antd";
import { AdminEmpty, AdminStatusBadge } from "@/pages/admin/components/admin-ui";
import { Check, ChevronRight, Copy, Link2, Maximize2, Minimize2, RefreshCw, Save } from "lucide-react";
import { AdminModal } from "@/pages/admin/ui/overlays";
import { ApiLogGenerationContent } from "./api-log-generation-content";
import { formatCredits } from "@/constant/credits";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { getAdminApiLog, getAdminApiLogByBillingOrder, queryAdminApiLogTask, recoverAdminApiLogTaskMedia, recoverAdminApiLogVideoByURL, type ApiCallLog } from "@/services/api/auth";
import { useUserStore } from "@/stores/use-user-store";
import { AdminUserDetailModal } from "./admin-user-detail-drawer";
import { mediaDeliverySummary, statusLabel } from "@/lib/generation-task-display";
import { capabilityText, requestKindText, logStatus, logBillingLabel, videoRecoveryAvailable } from "../logs/log-view";
import "../logs/logs-page.css";

export function ApiLogDetailModal({ logId = null, billingOrderId = null, onClose, onLogUpdated }: { logId?: string | null; billingOrderId?: string | null; onClose: () => void; onLogUpdated?: (log: ApiCallLog) => void }) {
    const { message, modal } = App.useApp();
    const adminAccess = useUserStore((state) => state.user?.adminAccess);
    const canViewUserDetails = hasAdminPermission(adminAccess, "admin.users.accounts");
    const [log, setLog] = useState<ApiCallLog | null>(null);
    const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const requestVersion = useRef(0);
    const [querying, setQuerying] = useState(false);
    const [providerRequestId, setProviderRequestId] = useState("");
    const [videoURL, setVideoURL] = useState("");
    const [resultText, setResultText] = useState("");

    const refresh = async (id: string) => {
        const version = requestVersion.current;
        const refreshed = await getAdminApiLog(id);
        if (version !== requestVersion.current) return refreshed.log;
        setLog(refreshed.log);
        setProviderRequestId(refreshed.log.providerRequestId || "");
        onLogUpdated?.(refreshed.log);
        return refreshed.log;
    };

    useEffect(() => {
        requestVersion.current += 1;
        setRefreshing(false);
        setSelectedUserId(null);
        if (!logId && !billingOrderId) {
            setLog(null);
            return;
        }
        let active = true;
        setLoading(true);
        setLog(null);
        setResultText("");
        setVideoURL("");
        const request = logId ? getAdminApiLog(logId) : getAdminApiLogByBillingOrder(billingOrderId!);
        void request
            .then((result) => {
                if (!active) return;
                setLog(result.log);
                setProviderRequestId(result.log.providerRequestId || "");
            })
            .catch((error) => active && message.error(error instanceof Error ? error.message : "读取请求详情失败"))
            .finally(() => active && setLoading(false));
        return () => {
            active = false;
            requestVersion.current += 1;
        };
    }, [billingOrderId, logId, message]);

    const runQuery = async () => {
        if (!log) return;
        setQuerying(true);
        setResultText("");
        try {
            const result = await queryAdminApiLogTask(log.id, providerRequestId.trim() || undefined);
            await refresh(log.id);
            if (result.recovered) {
                window.dispatchEvent(new CustomEvent("wallet:updated"));
                setResultText(result.billingSettled ? "查询成功，视频已转存并完成结算。" : "视频已转存，计费状态待核对。");
                message.success("视频任务恢复成功");
            } else {
                setResultText(`上游仍在生成中${result.providerStatus ? `（${result.providerStatus}）` : ""}，暂不扣费。`);
            }
        } catch (error) {
            setResultText(error instanceof Error ? error.message : "查询上游任务失败");
        } finally {
            setQuerying(false);
        }
    };

    const runURLRecovery = async () => {
        if (!log || !videoURL.trim()) return;
        setQuerying(true);
        setResultText("");
        try {
            const result = await recoverAdminApiLogVideoByURL(log.id, videoURL.trim(), providerRequestId.trim() || undefined);
            await refresh(log.id);
            window.dispatchEvent(new CustomEvent("wallet:updated"));
            setResultText(result.billingSettled ? "视频已转存并完成结算。" : "视频已转存，计费状态待核对。");
            message.success("视频转存成功");
        } catch (error) {
            setResultText(error instanceof Error ? error.message : "视频转存失败");
        } finally {
            setQuerying(false);
        }
    };

    const runMediaRecovery = async (refundedBilling?: "charge" | "waive") => {
        if (!log) return;
        setQuerying(true);
        setResultText("");
        try {
            await recoverAdminApiLogTaskMedia(log.id, refundedBilling);
            await refresh(log.id);
            setResultText("已重新排队保存作品。对象存储仍不可用时会先保存到服务器，稍后自动同步。");
            message.success("已重新排队保存作品");
        } catch (error) {
            setResultText(error instanceof Error ? error.message : "恢复作品保存失败");
        } finally {
            setQuerying(false);
        }
    };

    const confirmMediaRecovery = (refundedBilling?: "charge" | "waive") => {
        if (!log) return;
        if (!refundedBilling) {
            void runMediaRecovery();
            return;
        }
        const charge = refundedBilling === "charge";
        modal.confirm({
            getContainer: false,
            title: charge ? "恢复作品并补扣积分？" : "恢复作品并免除扣费？",
            content: charge ? `原订单已退回 ${formatCredits(log.billingReservedMicrocredits)} 积分预授权。恢复作品时从用户可用余额补扣；余额不足时操作失败，保留原退款状态。` : "原订单保持已退回状态，作品保存成功后不再扣费。",
            okText: charge ? "恢复并补扣" : "恢复，不扣费",
            cancelText: "取消",
            onOk: () => runMediaRecovery(refundedBilling),
        });
    };

    const outcome = log && logStatus(log);
    const close = () => {
        setSelectedUserId(null);
        onClose();
    };
    const refreshDetail = async () => {
        if (!log || refreshing || querying) return;
        const version = requestVersion.current;
        setRefreshing(true);
        try {
            await refresh(log.id);
        } catch (error) {
            if (version === requestVersion.current) message.error(error instanceof Error ? error.message : "刷新请求详情失败");
        } finally {
            if (version === requestVersion.current) setRefreshing(false);
        }
    };

    return (
        <>
            <AdminModal
                title={
                    <div className="api-log-detail-title">
                        <span>请求详情</span>
                        {outcome && <AdminStatusBadge label={`请求${outcome.label}`} tone={outcome.tone} title={log?.providerStatus} />}
                        <Button className="api-log-detail-refresh" type="text" size="small" icon={<RefreshCw className="size-3.5" />} loading={refreshing} disabled={!log || loading || querying} onClick={() => void refreshDetail()}>
                            刷新详情
                        </Button>
                    </div>
                }
                open={Boolean(logId || billingOrderId)}
                onCancel={close}
                centered
                flush
                width="min(1160px, calc(100vw - 32px))"
                rootClassName="api-log-detail-modal"
                footer={
                    <div className="api-log-detail-footer">
                        <div className="api-log-detail-footer-request">
                            {log && (
                                <>
                                    <span>请求 ID</span>
                                    <CopyValue value={log.id} />
                                </>
                            )}
                        </div>
                        <Button onClick={close}>关闭</Button>
                    </div>
                }
            >
                {loading ? (
                    <Skeleton active paragraph={{ rows: 10 }} />
                ) : log ? (
                    <LogDetail
                        key={log.id}
                        log={log}
                        providerRequestId={providerRequestId}
                        videoURL={videoURL}
                        resultText={resultText}
                        querying={querying}
                        onProviderRequestIdChange={setProviderRequestId}
                        onVideoURLChange={setVideoURL}
                        onQuery={runQuery}
                        onRecoverURL={runURLRecovery}
                        onViewUser={canViewUserDetails ? setSelectedUserId : undefined}
                        onRecoverMedia={confirmMediaRecovery}
                    />
                ) : (
                    <AdminEmpty size="compact" title="没有请求详情" />
                )}
            </AdminModal>
            <AdminUserDetailModal userId={canViewUserDetails ? selectedUserId : null} onClose={() => setSelectedUserId(null)} />
        </>
    );
}

type LogDetailProps = {
    log: ApiCallLog;
    onViewUser?: (userId: string) => void;
    providerRequestId: string;
    videoURL: string;
    resultText: string;
    querying: boolean;
    onProviderRequestIdChange: (value: string) => void;
    onVideoURLChange: (value: string) => void;
    onQuery: () => void;
    onRecoverURL: () => void;
    onRecoverMedia: (refundedBilling?: "charge" | "waive") => void;
};

function LogDetail({ log, providerRequestId, videoURL, resultText, querying, onProviderRequestIdChange, onVideoURLChange, onQuery, onRecoverURL, onViewUser, onRecoverMedia }: LogDetailProps) {
    const mediaRecoverable = log.taskStatus === "failed" && Boolean(log.mediaStage) && log.mediaStage !== "completed";
    const refunded = log.billingStatus === "refunded";
    const time = log.startedAt || log.createdAt;
    const userLabel = log.userDisplayName || log.userAccount || "未知用户";
    const userContent = (
        <div>
            <span>{userLabel}</span>
            {log.userAccount && log.userAccount !== userLabel ? <small>@{log.userAccount}</small> : null}
            {log.userRemark ? <div className="api-log-detail-user-remark">备注：{log.userRemark}</div> : null}
        </div>
    );

    return (
        <div className="api-log-detail-body">
            <section className="api-log-detail-summary" aria-label="调用信息">
                <h2>调用信息</h2>
                <Descriptions
                    className="api-log-facts-table"
                    bordered
                    size="small"
                    column={{ xs: 1, sm: 2 }}
                    items={[
                        {
                            key: "user",
                            label: "用户",
                            children:
                                onViewUser && log.userId?.trim() ? (
                                    <button type="button" className="api-log-detail-user-link" aria-label={`查看用户 ${userLabel} 详情`} onClick={() => onViewUser(log.userId)}>
                                        {userContent}
                                    </button>
                                ) : (
                                    userContent
                                ),
                        },
                        { key: "time", label: "请求时间", children: <time dateTime={time}>{formatTime(time)}</time> },
                        { key: "model", label: "模型", children: <code>{log.model || "未识别模型"}</code> },
                        { key: "channel", label: "渠道", children: log.channelName || "未记录渠道" },
                        { key: "kind", label: "能力 / 阶段", children: `${capabilityText(log.capability)} / ${requestKindText(log.requestKind)}` },
                        {
                            key: "outcome",
                            label: "耗时 / 响应",
                            children: (
                                <>
                                    {formatDuration(log.durationMs)}
                                    <small>{log.statusCode ? `HTTP ${log.statusCode}` : "未返回响应码"}</small>
                                </>
                            ),
                        },
                        {
                            key: "plugin",
                            label: "协议插件",
                            children: (
                                <>
                                    {log.protocolPluginName || log.protocolPluginId || "未记录"}
                                    <small>{log.protocolPluginVersion}</small>
                                </>
                            ),
                        },
                        { key: "task", label: "任务状态", children: log.taskStatus ? mediaDeliverySummary(log.taskStatus, log.mediaStage) || statusLabel[log.taskStatus] : "未关联任务" },
                        { key: "path", label: "请求路径", span: 2, children: <code>{[log.method, log.path].filter(Boolean).join(" ") || "未记录请求路径"}</code> },
                    ]}
                />
                {log.error || log.errorCode ? (
                    <Alert
                        type="error"
                        showIcon
                        title="错误原因"
                        description={
                            <span className="api-log-detail-error">
                                {log.error || "上游未返回错误详情"}
                                {log.errorCode && <code>{log.errorCode}</code>}
                            </span>
                        }
                    />
                ) : null}
            </section>
            <section className="api-log-detail-usage" aria-label="用量与费用">
                <h2>用量与费用</h2>
                <Descriptions
                    className="api-log-facts-table"
                    bordered
                    size="small"
                    column={{ xs: 1, sm: 2, lg: 3 }}
                    items={[
                        { key: "input", label: "输入 Token", children: log.usageAvailable ? log.inputTokens.toLocaleString() : "未返回" },
                        { key: "output", label: "输出 Token", children: log.usageAvailable ? log.outputTokens.toLocaleString() : "未返回" },
                        { key: "cache", label: "缓存命中", children: log.usageAvailable ? log.cachedTokens.toLocaleString() : "未返回" },
                        { key: "billing", label: "计费状态", children: logBillingLabel(log) },
                        { key: "settled", label: "实际扣费", children: !log.billable ? "不计费" : !log.billingAvailable ? "未扣积分" : log.billingSettledMicrocredits !== undefined ? `${formatCredits(log.billingSettledMicrocredits)} 积分` : "未结算" },
                        { key: "reserved", label: "预授权", children: !log.billable ? "不适用" : log.billingAvailable ? `${formatCredits(log.billingReservedMicrocredits)} 积分` : "未记录" },
                        { key: "credit-cost", label: "积分成本", children: log.creditCostMicrocredits !== undefined ? `${formatCredits(log.creditCostMicrocredits)} 积分` : log.creditCostConfigured ? "待核算" : "未配置" },
                        { key: "upstream-cost", label: "上游成本", children: log.costAvailable ? `${log.currency || "USD"} ${(log.estimatedCostMicros / 1_000_000).toFixed(6)}` : "未配置成本" },
                        { key: "billable", label: "计费属性", children: log.billable ? "计费调用" : "不计费" },
                        ...(log.capability === "video" ? [{ key: "polls", label: "视频轮询", children: `${log.pollCount || 0} 次` }] : []),
                    ]}
                />
            </section>
            <div className="api-log-detail-content">
                {mediaRecoverable ? (
                    <section className="api-log-detail-section api-log-recovery-section">
                        <div className="api-log-detail-section-heading">
                            <h2>作品保存恢复</h2>
                            <span className="api-log-detail-caption">作品已生成，可重新保存</span>
                        </div>
                        <div className="api-log-recovery-body">
                            <div className="api-log-recovery-row">
                                <div className="api-log-recovery-label">
                                    <span>重新保存作品</span>
                                    <small>{refunded ? "原订单已退回，请选择恢复后是否补扣" : "保存成功后按原订单结算"}</small>
                                </div>
                                {refunded ? (
                                    <>
                                        <Button icon={<Save className="size-3.5" />} loading={querying} onClick={() => onRecoverMedia("waive")}>
                                            恢复，不扣费
                                        </Button>
                                        <Button type="primary" icon={<Save className="size-3.5" />} loading={querying} onClick={() => onRecoverMedia("charge")}>
                                            恢复并补扣
                                        </Button>
                                    </>
                                ) : (
                                    <Button type="primary" icon={<Save className="size-3.5" />} loading={querying} onClick={() => onRecoverMedia()}>
                                        重新保存
                                    </Button>
                                )}
                            </div>
                            {resultText ? <Alert className="api-log-recovery-result" type={resultText.includes("失败") || resultText.includes("错误") || resultText.includes("请") ? "error" : "success"} showIcon message={resultText} /> : null}
                        </div>
                    </section>
                ) : null}

                {videoRecoveryAvailable(log) ? (
                    <section className="api-log-detail-section api-log-recovery-section">
                        <div className="api-log-detail-section-heading">
                            <h2>视频任务恢复</h2>
                        </div>
                        <div className="api-log-recovery-body">
                            <div className="api-log-recovery-row">
                                <div className="api-log-recovery-label">
                                    <span>供应商任务 ID</span>
                                    <small>默认使用当前记录，可手动覆盖</small>
                                </div>
                                <Input aria-label="供应商任务 ID" className="api-log-recovery-input" value={providerRequestId} onChange={(event) => onProviderRequestIdChange(event.target.value)} placeholder="输入供应商任务 ID" />
                                <Button type="primary" icon={<RefreshCw className="size-3.5" />} loading={querying} onClick={onQuery}>
                                    查询上游任务
                                </Button>
                            </div>
                            <div className="api-log-recovery-row">
                                <div className="api-log-recovery-label">
                                    <span>视频 URL 转存</span>
                                    <small>仅支持公网 HTTP / HTTPS 视频地址</small>
                                </div>
                                <Input
                                    aria-label="视频 URL 转存"
                                    className="api-log-recovery-input"
                                    prefix={<Link2 className="size-4 text-foreground/35" />}
                                    value={videoURL}
                                    onChange={(event) => onVideoURLChange(event.target.value)}
                                    placeholder="https://example.com/video.mp4"
                                />
                                <Button icon={<Save className="size-3.5" />} loading={querying} disabled={!videoURL.trim()} onClick={onRecoverURL}>
                                    转存并回写
                                </Button>
                            </div>
                            {resultText ? (
                                <Alert className="api-log-recovery-result" type={resultText.includes("失败") || resultText.includes("错误") ? "error" : resultText.includes("生成中") ? "warning" : "success"} showIcon message={resultText} />
                            ) : null}
                        </div>
                    </section>
                ) : null}

                {log.capability === "video" ? <ApiLogGenerationContent key={log.id} logId={log.id} content={log.generationContent} /> : null}

                <PayloadSection request={log.requestBody} response={log.responseBody} />
            </div>
            <details className="api-log-detail-trace">
                <summary>
                    <ChevronRight className="size-4" aria-hidden="true" /> 更多标识与上游地址
                </summary>
                <dl>
                    <InfoItem label="请求 ID" value={<CopyValue value={log.id} />} />
                    {log.protocolPluginId && <InfoItem label="插件 ID" value={<CopyValue value={log.protocolPluginId} />} />}
                    {log.protocolProviderId && <InfoItem label="协议 ID" value={<CopyValue value={log.protocolProviderId} />} />}
                    {log.taskId && <InfoItem label="任务 ID" value={<CopyValue value={log.taskId} />} />}
                    {log.providerRequestId && <InfoItem label="供应商任务 ID" value={<CopyValue value={log.providerRequestId} />} />}
                    {log.upstreamUrl && <InfoItem label="上游渠道 URL" value={<CopyValue value={log.upstreamUrl} />} />}
                    {log.requestContentType && <InfoItem label="Content-Type" value={<code>{log.requestContentType}</code>} />}
                </dl>
            </details>
        </div>
    );
}

function InfoItem({ label, value, detail }: { label: string; value: ReactNode; detail?: string }) {
    return (
        <div className="api-log-detail-info-item">
            <dt>{label}</dt>
            <dd>
                {value}
                {detail && <small>{detail}</small>}
            </dd>
        </div>
    );
}

function CopyValue({ value }: { value: string }) {
    return (
        <Typography.Text className="api-log-copy-value" copyable={{ text: value, tooltips: ["复制", "已复制"] }}>
            <span>{value}</span>
        </Typography.Text>
    );
}

function PayloadSection({ request, response }: { request?: string; response?: string }) {
    const [tab, setTab] = useState(request || !response ? "request" : "response");
    const [expanded, setExpanded] = useState(false);
    const value = tab === "request" ? request : response;
    if (!request && !response) {
        return (
            <section className="api-log-detail-section api-log-payload-unrecorded" aria-label="原始报文">
                <h2>原始报文</h2>
                <p>未记录请求和响应报文</p>
            </section>
        );
    }
    return (
        <section className={`api-log-detail-section api-log-payload-section${expanded ? " is-expanded" : ""}`} aria-label="原始报文">
            <Tabs
                size="small"
                activeKey={tab}
                onChange={setTab}
                tabBarExtraContent={{
                    left: <h2>原始报文</h2>,
                    right: value ? (
                        <div className="api-log-payload-actions">
                            <Button type="text" size="small" icon={expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                                {expanded ? "收起报文" : "展开查看"}
                            </Button>
                            <Typography.Text
                                className="api-log-copy-action"
                                copyable={{
                                    text: value,
                                    tooltips: ["复制报文", "已复制"],
                                    icon: [
                                        <>
                                            <Copy aria-hidden="true" />
                                            复制
                                        </>,
                                        <>
                                            <Check aria-hidden="true" />
                                            已复制
                                        </>,
                                    ],
                                }}
                            />
                        </div>
                    ) : null,
                }}
                items={[
                    { key: "request", label: "请求", body: request },
                    { key: "response", label: "响应", body: response },
                ].map(({ key, label, body }) => ({
                    key,
                    label,
                    children: body ? (
                        <pre className="api-log-payload" tabIndex={0} aria-label={`${label}报文`}>
                            {body}
                        </pre>
                    ) : (
                        <p className="api-log-payload-empty">未记录{label}报文</p>
                    ),
                }))}
            />
        </section>
    );
}

function formatTime(value?: string) {
    return value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "--";
}

function formatDuration(value: number) {
    if (value < 1_000) return `${value} ms`;
    if (value < 60_000) return `${(value / 1_000).toFixed(value < 10_000 ? 1 : 0)} 秒`;
    return `${Math.floor(value / 60_000)} 分 ${Math.round((value % 60_000) / 1_000)} 秒`;
}
