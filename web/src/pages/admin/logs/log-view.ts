import type { ApiCallLog } from "@/services/api/auth";

export type LogView = "overview" | "troubleshoot" | "billing" | "all";

export function normalizeLogView(value: string | null): LogView {
    return value === "troubleshoot" || value === "billing" || value === "all" ? value : "overview";
}

type LogViewStorage = Pick<Storage, "getItem" | "setItem">;

export function logViewStorageKey(userId: string) {
    return `admin-console:${encodeURIComponent(userId)}:api-log-view`;
}

export function readLogViewPreference(userId?: string, storage?: LogViewStorage): LogView {
    if (!userId) return "overview";
    try {
        const source = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
        return normalizeLogView(source?.getItem(logViewStorageKey(userId)) ?? null);
    } catch {
        return "overview";
    }
}

export function writeLogViewPreference(userId: string | undefined, view: LogView, storage?: LogViewStorage) {
    if (!userId) return;
    try {
        const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
        target?.setItem(logViewStorageKey(userId), view);
    } catch {
        // 浏览器禁用存储时，当前视图仍由 URL 保持可用。
    }
}

const capabilityLabels: Record<string, string> = { text: "文本", image: "图片", video: "视频", audio: "音频" };
const requestKindLabels = {
    create: "模型生成",
    poll: "状态查询",
    download: "结果下载",
    upload: "上传 OSS",
    local_save: "保存文件",
    local_fallback: "本地兜底保存",
    offload: "同步 OSS",
    register: "登记素材",
    repair: "结果修复",
    "": "上游请求",
};

export function capabilityText(value: string) {
    return capabilityLabels[value] || "未知";
}

export function requestKindText(value: ApiCallLog["requestKind"]) {
    return requestKindLabels[value] || "上游请求";
}

export function logStatus(log: Pick<ApiCallLog, "status" | "providerStatus">) {
    const providerStatus = log.providerStatus?.toLowerCase();
    if (log.status === "failed" || ["failed", "cancelled", "canceled", "expired"].includes(providerStatus || "")) return { label: "失败", tone: "error" as const };
    if (["queued", "pending", "processing", "running", "in_progress"].includes(providerStatus || "")) return { label: "处理中", tone: "warning" as const };
    return { label: "成功", tone: "success" as const };
}

export function logBillingLabel(log: Pick<ApiCallLog, "billable" | "billingAvailable" | "billingStatus">) {
    if (!log.billable) return "不计费";
    if (!log.billingAvailable) return "未扣积分";
    const labels = { settled: "已结算", refunded: "已退回", uncertain: "待核对", running: "运行中", reserved: "已预授权" };
    return log.billingStatus ? labels[log.billingStatus] : "已预授权";
}

// 人工查询上游只针对失败的视频生成：任务已成功或仍在运行时不开放入口，避免误触发结算。
// 任务记录缺失时以调用结果为准，后端仍会校验任务归属并拒绝不可恢复的记录。
export function videoRecoveryAvailable(log: Pick<ApiCallLog, "capability" | "taskId" | "taskStatus" | "status">) {
    if (log.capability !== "video" || !log.taskId) return false;
    return log.taskStatus === "failed" || (log.status === "failed" && !log.taskStatus);
}
