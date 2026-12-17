import type { ColumnType } from "antd/es/table";
import { saveAs } from "file-saver";
import { ArrowDown, Download, Play, ZoomIn } from "lucide-react";
import { useState } from "react";

import { MediaPreview } from "@/components/media-preview";
import { formatCredits } from "@/constant/credits";
import { mediaDeliverySummary, operationLabelByValue } from "@/lib/generation-task-display";
import { AdminStatusBadge } from "@/pages/admin/components/admin-ui";
import { IconButton } from "@/pages/admin/ui/controls";
import { AdminRecordCell, AdminRecordTime } from "@/pages/admin/ui/record";
import type { ApiCallLog } from "@/services/api/auth";
import { capabilityText, logBillingLabel, logStatus, requestKindText, videoRecoveryAvailable } from "./log-view";

type LogColumn = ColumnType<ApiCallLog>;

const missing = <span className="admin-log-missing">—</span>;
const imageOperations: Record<string, string> = { text_to_image: "文生图", image_to_image: "图生图", layered_generation: "分层生成", layer_decomposition: "拆分已有图" };

function RequestCell({ log, onDetail }: { log: ApiCallLog; onDetail: (id: string) => void }) {
    const operation = log.operation || "";
    const type = log.requestKind && log.requestKind !== "create" ? requestKindText(log.requestKind) : imageOperations[operation] || operationLabelByValue.get(operation) || `${capabilityText(log.capability)}生成`;
    return (
        <div className="admin-log-stack">
            <button type="button" className="admin-log-detail-link admin-log-model admin-log-ellipsis" title={log.model} aria-label={`查看请求详情 ${log.id}`} onClick={() => onDetail(log.id)}>
                {log.model || "未识别模型"}
            </button>
            <span className="admin-log-secondary admin-log-ellipsis" title={operation || undefined}>
                {capabilityText(log.capability)} · {type}
            </span>
        </div>
    );
}

function UserCell({ log }: { log: ApiCallLog }) {
    const actor = log.userDisplayName || log.userAccount || "未知用户";
    const account = log.userAccount && log.userAccount !== actor ? `@${log.userAccount}` : undefined;
    const remark = log.userRemark?.trim();
    return (
        <div className="admin-log-stack">
            <strong className="admin-record-primary" title={actor}>
                {actor}
            </strong>
            {account && (
                <span className="admin-record-secondary" title={account}>
                    {account}
                </span>
            )}
            {remark && (
                <span className="admin-record-secondary" title={remark}>
                    {remark}
                </span>
            )}
        </div>
    );
}

function ExecutionCell({ log }: { log: ApiCallLog }) {
    const endpoint = [log.method, log.path].filter(Boolean).join(" ");
    return (
        <div className="admin-log-stack">
            <span className="admin-log-ellipsis">
                {requestKindText(log.requestKind)}
                {log.pollCount > 0 && ` · 轮询 ${log.pollCount} 次`}
            </span>
            {endpoint ? (
                <span className="admin-log-secondary admin-log-endpoint admin-log-ellipsis" title={endpoint}>
                    {endpoint}
                </span>
            ) : null}
        </div>
    );
}

function DurationCell({ milliseconds }: { milliseconds: number }) {
    const minutes = milliseconds >= 60_000;
    const text = minutes ? `${Number((milliseconds / 60_000).toFixed(1))} min` : milliseconds >= 1000 ? `${Number((milliseconds / 1000).toFixed(1))} s` : `${milliseconds} ms`;
    return (
        <span className="admin-log-duration" title={`${milliseconds.toLocaleString()} 毫秒`}>
            {text}
        </span>
    );
}

export function downloadLogMedia(url: string, kind: "image" | "video") {
    saveAs(url, `api-call-${kind}.${kind === "video" ? "mp4" : "png"}`);
}

function MediaResult({ log, onPreview }: { log: ApiCallLog; onPreview: (log: ApiCallLog) => void }) {
    const url = log.mediaPreviewUrl;
    const kind = log.mediaPreviewKind;
    const [unavailableUrl, setUnavailableUrl] = useState("");
    const dimensions =
        log.mediaWidth && log.mediaHeight ? (
            <span className="admin-log-secondary admin-log-resolution" title="首个预览作品的原始尺寸">
                {log.mediaWidth}×{log.mediaHeight}
            </span>
        ) : null;
    if (!url || !kind)
        return dimensions ? (
            <div className="admin-log-stack">
                {missing}
                {dimensions}
            </div>
        ) : (
            missing
        );
    const previewUnavailable = unavailableUrl === url;
    const label = previewUnavailable ? "预览不可用，素材可能已删除" : `预览${kind === "video" ? "视频" : "图片"}`;
    return (
        <div className="admin-log-stack">
            <div className="admin-log-inline">
                <button type="button" className="admin-log-thumbnail" title={label} aria-label={label} disabled={previewUnavailable} onClick={() => onPreview(log)}>
                    <MediaPreview src={url} kind={kind} alt="生成结果" loading="lazy" className="admin-log-thumbnail-media" fallbackLabel="预览不可用" onUnavailable={() => setUnavailableUrl(url)} />
                    {!previewUnavailable && <span className={`admin-log-thumbnail-icon${kind === "video" ? " is-video" : ""}`}>{kind === "video" ? <Play size={14} fill="currentColor" /> : <ZoomIn size={16} />}</span>}
                </button>
                <IconButton size="sm" variant="ghost" icon={Download} title="下载原文件" aria-label="下载原文件" onClick={() => downloadLogMedia(url, kind)} />
            </div>
            {dimensions}
        </div>
    );
}

function ResultCell({ log, onDetail }: { log: ApiCallLog; onDetail: (id: string) => void }) {
    const status = logStatus(log);
    const error = [log.error, log.errorCode].filter(Boolean).join(" · ");
    const httpStatus = log.statusCode > 0 ? `HTTP ${log.statusCode}` : "";
    const httpError = log.statusCode >= 400 ? httpStatus : "";
    let summary = httpStatus;
    if (error) summary = error;
    else if (status.tone === "error") summary = (log.status === "failed" ? httpError : log.providerStatus) || "未返回错误详情";
    else if (status.tone === "success" && log.requestKind === "create") {
        if (log.capability === "image" && log.mediaCount > 0) summary = `生成 ${log.mediaCount} 张图片`;
        if (log.capability === "text" && log.usageAvailable) summary = `输出 ${log.outputTokens.toLocaleString()} tokens`;
    }
    const delivery = log.mediaStage ? mediaDeliverySummary(log.taskStatus, log.mediaStage) : "";
    return (
        <div className="admin-log-stack">
            <div className="admin-log-inline">
                <AdminStatusBadge {...status} title={log.providerStatus} />
                {summary && (
                    <span className={`admin-log-result-text admin-log-ellipsis${error ? " is-error" : ""}`} title={summary}>
                        {summary}
                    </span>
                )}
            </div>
            {delivery && (
                <div className={`admin-log-secondary admin-log-ellipsis${log.mediaStage !== "completed" ? " admin-log-delivery-warning" : ""}`} title={delivery}>
                    {delivery}
                </div>
            )}
            {videoRecoveryAvailable(log) && (
                <button type="button" className="admin-log-detail-link admin-log-recovery" onClick={() => onDetail(log.id)}>
                    可恢复
                </button>
            )}
        </div>
    );
}

const identityColumns: LogColumn[] = [
    {
        key: "time",
        title: (
            <span className="admin-log-time-heading" title="按记录时间从新到旧">
                时间 <ArrowDown size={12} aria-hidden="true" />
            </span>
        ),

        onHeaderCell: () => ({ "aria-sort": "descending" }),
        render: (_, log) => <AdminRecordTime value={log.createdAt} />,
    },
    { key: "user", title: "用户", render: (_, log) => <UserCell log={log} /> },
];

const billingColumns: LogColumn[] = [
    {
        key: "cost",
        title: "成本积分",
        align: "right",

        render: (_, log) => (log.creditCostMicrocredits !== undefined ? formatCredits(log.creditCostMicrocredits) : log.creditCostConfigured ? "待核算" : <span className="admin-log-secondary">未配置</span>),
    },
    {
        key: "usage",
        title: "Tokens 入 / 出",
        align: "right",

        render: (_, log) =>
            log.usageAvailable ? (
                <div className="admin-log-stack">
                    <span>
                        {log.inputTokens.toLocaleString()} / {log.outputTokens.toLocaleString()}
                    </span>
                    {log.cachedTokens > 0 && <span className="admin-log-secondary">缓存命中 {log.cachedTokens.toLocaleString()}</span>}
                    {!!log.cacheWriteTokens && <span className="admin-log-secondary">缓存写入 {log.cacheWriteTokens.toLocaleString()}</span>}
                </div>
            ) : (
                <span className="admin-log-secondary">未返回</span>
            ),
    },
];

export function getLogColumns(onDetail: (id: string) => void, onPreview: (log: ApiCallLog) => void): LogColumn[] {
    const model: LogColumn = { key: "request", title: "模型", render: (_, log) => <RequestCell log={log} onDetail={onDetail} /> };
    const channel: LogColumn = {
        key: "channel",
        title: "渠道 / 协议",

        render: (_, log) => (
            <AdminRecordCell primary={log.channelName || "未记录渠道"} secondary={log.protocolPluginId ? [log.protocolPluginName || log.protocolPluginId, log.protocolPluginVersion, log.protocolProviderId].filter(Boolean).join(" · ") : "协议未记录"} />
        ),
    };
    const result: LogColumn = { key: "result", title: "结果", render: (_, log) => <ResultCell log={log} onDetail={onDetail} /> };
    const preview: LogColumn = { key: "preview", title: "作品", render: (_, log) => <MediaResult log={log} onPreview={onPreview} /> };
    const duration: LogColumn = { key: "duration", title: "耗时", render: (_, log) => <DurationCell milliseconds={log.durationMs} /> };
    const execution: LogColumn = { key: "execution", title: "请求过程", render: (_, log) => <ExecutionCell log={log} /> };
    const charge: LogColumn = {
        key: "charge",
        title: "预扣/实收",

        align: "right",
        render: (_, log) => {
            const status = log.billable && log.billingAvailable ? log.billingStatus : undefined;
            return (
                <div className="admin-log-stack">
                    <span className="tabular-nums">
                        {log.billable && log.billingAvailable ? formatCredits(log.billingReservedMicrocredits) : missing}
                        {" / "}
                        {log.billable && log.billingAvailable && log.billingSettledMicrocredits !== undefined ? formatCredits(log.billingSettledMicrocredits) : missing}
                    </span>
                    <AdminStatusBadge label={logBillingLabel(log)} tone={status === "settled" ? "success" : status === "uncertain" ? "warning" : "neutral"} />
                </div>
            );
        },
    };
    return [...identityColumns, model, preview, channel, execution, duration, result, charge, ...billingColumns].map((column) => ({ ...column, align: "left" as const }));
}
