import { App, Button, Dropdown, Form, Input, InputNumber, Skeleton, Switch } from "antd";
import type { MenuProps } from "antd";
import { AlertTriangle, Bot, Database, Gauge, Infinity as InfinityIcon, MoreHorizontal, Network, RefreshCw, RotateCcw, Save, Search, ShieldCheck, TimerReset, Orbit } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useBlocker } from "react-router";

import { cn } from "@/lib/utils";
import { getAdminRuntimePolicySetting, getAdminSelfUseRuntimePolicy, resetAdminRuntimePolicySetting, updateAdminRuntimePolicySetting, type RuntimePolicySetting } from "@/services/api/auth";
import { useAdminContext } from "../admin-context";
import { AdminPageFrame } from "../components/admin-shell";
import { AdminStatusBadge, SettingsSectionCard } from "../components/admin-ui";
import { resourcePolicyFields } from "../lib/resource-policy-fields";

type PolicyGroup = "resource" | "storage" | "task" | "request";
type RuntimePolicyDraft = Pick<RuntimePolicySetting, "resource" | "storage" | "task" | "request">;
type PolicyField = {
    [Group in PolicyGroup]: {
        group: Group;
        name: Extract<keyof RuntimePolicyDraft[Group], string>;
        label: string;
        extra: string;
        unit: string;
        min?: number;
        max: number;
    };
}[PolicyGroup];
type PolicySectionDefinition = {
    id: string;
    icon: ReactNode;
    title: string;
    shortTitle: string;
    description: string;
    fields: PolicyField[];
    status?: ReactNode;
};

type PolicyNumberControlProps = {
    value?: number;
    onChange?: (value: number | null) => void;
    inputId: string;
    label: string;
    unit: string;
    min: number;
    max: number;
    disabled: boolean;
    dirty: boolean;
    onReset: () => void;
};

const resourceFields: PolicyField[] = resourcePolicyFields;

const storageFields: PolicyField[] = [
    { group: "storage", name: "transferTimeoutSeconds", label: "对象存储传输超时", extra: "对象存储上传、下载、删除与连接测试的最长等待时间。", unit: "秒", min: 10, max: 3_600 },
    {
        group: "storage",
        name: "accessURLTTLSeconds",
        label: "访问地址有效期",
        extra: "浏览器访问对象资源及公开签名地址的有效期（上限 30 天；设 2419200 秒可使 URL 在 7 天窗口内保持稳定）。",
        unit: "秒",
        min: 60,
        max: 2_592_000,
    },
    { group: "storage", name: "providerAccessURLTTLSeconds", label: "厂商访问地址有效期", extra: "模型或其他外部厂商读取对象资源时使用的地址有效期。", unit: "秒", min: 300, max: 86_400 },
    { group: "storage", name: "nonSeekableBufferMB", label: "非可寻址上传缓冲", extra: "S3 兼容存储接收不可重复读取请求体时的最大内存缓冲。", unit: "MB", max: 999 },
    { group: "storage", name: "errorBodyKB", label: "错误响应保留", extra: "对象存储错误响应中最多保留的诊断内容。", unit: "KB", max: 1_024 },
];
const concurrencyFields: PolicyField[] = [
    { group: "task", name: "workerConcurrency", label: "Worker 并发", extra: "集群同时执行的后台任务数。", unit: "个", max: 999 },
    { group: "task", name: "channelConcurrency", label: "全局渠道并发", extra: "渠道选择跟随系统时采用的并发上限。", unit: "个", max: 999 },
    { group: "task", name: "activeTaskLimit", label: "账号活动任务", extra: "单账号跨项目同时排队或运行的任务总数。", unit: "个", max: 999 },
];

const timeoutFields: PolicyField[] = [
    { group: "task", name: "imageTimeoutMinutes", label: "图片任务超时", extra: "图片任务进入失败状态前的最长执行时间。", unit: "分钟", max: 9_999 },
    { group: "task", name: "textTimeoutMinutes", label: "文本任务超时", extra: "文本任务的最长执行时间。", unit: "分钟", max: 9_999 },
    { group: "task", name: "audioTimeoutMinutes", label: "音频任务超时", extra: "音频任务的最长执行时间。", unit: "分钟", max: 9_999 },
    { group: "task", name: "videoTimeoutMinutes", label: "视频任务超时", extra: "视频任务的最长执行时间。", unit: "分钟", max: 9_999 },
    { group: "task", name: "storyboardTimeoutMinutes", label: "分镜任务超时", extra: "Agent 分镜任务的最长执行时间。", unit: "分钟", max: 9_999 },
    { group: "task", name: "defaultTimeoutMinutes", label: "默认任务超时", extra: "未匹配专用类型时使用的最长执行时间。", unit: "分钟", max: 9_999 },
];

const agentFields: PolicyField[] = [
    { group: "resource", name: "agentHistoryMB", label: "每账号 Agent 历史容量", extra: "包括会话、消息、事件和撤销快照。调低不会删除历史；购买文件空间不改变此上限。", unit: "MiB", max: 999_999 },
    { group: "resource", name: "agentHistoryGlobalMB", label: "平台 Agent 热历史池", extra: "所有账号热 Agent 历史合计上限。旧终态会优先压缩归档，仍不足时拒绝新的历史写入。", unit: "MiB", max: 16_777_216 },
    {
        group: "task",
        name: "agentStepMaxOutputTokens",
        label: "单步输出上限",
        extra: "画布 Agent 每次模型调用的输出上限，含思考、正文与工具调用参数。0 表示不限制，此时只有单步超时兜底；抬高可以避免长思考模型被截断后返回空内容。",
        unit: "token",
        min: 0,
        max: 131_072,
    },
    {
        group: "task",
        name: "agentStepTimeoutSeconds",
        label: "单步超时",
        extra: "画布 Agent 单步模型调用的最长等待时间，到点会中止这一步并自动关思考重试一次。0 表示沿用“文本任务超时”，不再单独计时。",
        unit: "秒",
        min: 0,
        max: 3_600,
    },
    {
        group: "task",
        name: "agentMaxSessions",
        label: "全局执行上限",
        extra: "同时执行的 Agent 轮次，新安装默认 8。审批等待不占全局执行名额，降低上限不会中断已开始的对话；实际执行还受 Agent 服务容量约束。",
        unit: "个",
        max: 64,
    },
    {
        group: "task",
        name: "agentMaxRunsPerUser",
        label: "账号进行中对话",
        extra: "每个账号跨项目的 Agent 轮次上限，默认 5。排队、等待确认和等待清理的轮次均占名额。",
        unit: "个",
        min: 1,
        max: 64,
    },
];

const rateFields: PolicyField[] = [
    { group: "request", name: "taskCreatePerMinute", label: "任务创建", extra: "每账号每分钟允许创建的任务数。", unit: "次/分钟", max: 999_999 },
    { group: "request", name: "resourceUploadPerMinute", label: "资源上传", extra: "每账号每分钟上传资源的次数。", unit: "次/分钟", max: 999_999 },
    { group: "request", name: "resourceImportPerMinute", label: "资源导入", extra: "每账号每分钟导入远程资源的次数。", unit: "次/分钟", max: 999_999 },
    { group: "request", name: "assetWritePerMinute", label: "素材写入", extra: "每账号每分钟写入素材的次数。", unit: "次/分钟", max: 999_999 },
    { group: "request", name: "canvasWritePerMinute", label: "画布写入", extra: "每账号每分钟写入画布的次数。", unit: "次/分钟", max: 999_999 },
    { group: "request", name: "registerPerHour", label: "账号注册", extra: "每 IP 每小时允许的注册请求次数，包含失败尝试；多人共用网络时建议至少 30 次。", unit: "次/小时", max: 999_999 },
    { group: "request", name: "emailCodePerHour", label: "邮箱验证码", extra: "每 IP 每小时的验证码请求次数，建议至少 60 次；单邮箱另限每小时 10 次，发送后需间隔 60 秒。", unit: "次/小时", max: 999_999 },
    { group: "request", name: "loginIPPerTenMinutes", label: "登录 IP", extra: "每 IP 每 10 分钟允许登录的次数。", unit: "次/10分钟", max: 999_999 },
    { group: "request", name: "loginAccountPerTenMinutes", label: "登录账号组合", extra: "同一 IP 与账号组合每 10 分钟的登录次数。", unit: "次/10分钟", max: 999_999 },
    { group: "request", name: "systemRelayPerMinute", label: "系统渠道中转", extra: "每账号每分钟使用系统渠道的请求数。", unit: "次/分钟", max: 999_999 },
    { group: "request", name: "customRelayPerMinute", label: "自定义渠道中转", extra: "每账号每分钟使用自定义渠道的请求数。", unit: "次/分钟", max: 999_999 },
];

const relayFields: PolicyField[] = [
    { group: "request", name: "customRelayConcurrency", label: "自定义渠道并发", extra: "单账号同时进行的自定义渠道请求数。", unit: "个", max: 999 },
    { group: "request", name: "customRelayRequestMB", label: "自定义渠道请求体", extra: "中转到自定义上游的请求体上限。", unit: "MB", max: 999 },
    { group: "request", name: "customRelayResponseMB", label: "自定义渠道响应体", extra: "自定义上游 JSON 与流式响应的读取上限。", unit: "MB", max: 999 },
    { group: "request", name: "customRelayTimeoutMinutes", label: "自定义渠道超时", extra: "自定义渠道连接与响应的最长等待时间。", unit: "分钟", max: 9_999 },
    { group: "request", name: "systemRelayRequestMB", label: "系统渠道请求体", extra: "中转到系统渠道的请求体上限。", unit: "MB", max: 999 },
    { group: "request", name: "systemRelayResponseMB", label: "系统渠道响应体", extra: "系统渠道上游响应的读取上限。", unit: "MB", max: 999 },
    { group: "request", name: "channelCircuitFailureCount", label: "熔断失败次数", extra: "一分钟内连续失败达到该值后打开熔断。", unit: "次", max: 999 },
    { group: "request", name: "channelCircuitOpenSeconds", label: "熔断持续时间", extra: "渠道熔断打开后拒绝请求的时间。", unit: "秒", max: 86_400 },
];

const policySections: PolicySectionDefinition[] = [
    { id: "policy-resource", icon: <Database className="size-4" aria-hidden="true" />, title: "资源与账号配额", shortTitle: "资源配额", description: "上传、文件容量、结构化数据和历史记录上限。", fields: resourceFields },
    {
        id: "policy-storage",
        icon: <Database className="size-4" aria-hidden="true" />,
        title: "对象存储运行时",
        shortTitle: "对象存储",
        description: "对象存储传输、签名地址和上传缓冲策略。",
        fields: storageFields,
        status: <AdminStatusBadge label="保存后热更新" tone="info" />,
    },
    {
        id: "policy-concurrency",
        icon: <Gauge className="size-4" aria-hidden="true" />,
        title: "任务与并发",
        shortTitle: "任务并发",
        description: "后台任务消费、渠道调度和单账号活动任务上限。",
        fields: concurrencyFields,
        status: <AdminStatusBadge label="保存后热更新" tone="info" />,
    },
    { id: "policy-timeout", icon: <TimerReset className="size-4" aria-hidden="true" />, title: "任务超时", shortTitle: "任务超时", description: "不同生成类型的最长执行时间。", fields: timeoutFields },
    {
        id: "policy-agent",
        icon: <Orbit className="size-4" aria-hidden="true" />,
        title: "画布 Agent",
        shortTitle: "Agent",
        description: "每账号历史容量、进行中的对话数量，以及单步模型调用的输出上限和时限。",
        fields: agentFields,
        status: <AdminStatusBadge label="保存后热更新" tone="info" />,
    },
    { id: "policy-rate", icon: <ShieldCheck className="size-4" aria-hidden="true" />, title: "业务频控", shortTitle: "业务频控", description: "账号与 IP 维度的固定窗口请求限制。", fields: rateFields },
    { id: "policy-relay", icon: <Network className="size-4" aria-hidden="true" />, title: "渠道中转与熔断", shortTitle: "中转与熔断", description: "请求体、响应体、并发、超时和上游故障保护。", fields: relayFields },
];
const allPolicyFields = policySections.flatMap((section) => section.fields);
const totalPolicyFieldCount = allPolicyFields.length;

export default function RuntimePolicySettingsPage() {
    const { message, modal } = App.useApp();
    const { references } = useAdminContext();
    const [savedSetting, setSavedSetting] = useState<RuntimePolicySetting | null>(null);
    const [draft, setDraft] = useState<RuntimePolicyDraft | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [presetLoading, setPresetLoading] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [saveError, setSaveError] = useState("");
    const [activeSectionId, setActiveSectionId] = useState(policySections[0].id);
    const [fieldSearch, setFieldSearch] = useState("");
    const [changedOnly, setChangedOnly] = useState(false);
    const [form] = Form.useForm<RuntimePolicyDraft>();
    const requestVersionRef = useRef(0);
    const formReadyRef = useRef(false);
    const navigationConfirmOpenRef = useRef(false);
    const navigationTriggerRef = useRef<HTMLElement | null>(null);
    const userNameById = useMemo(() => new Map(references.users.map((user) => [user.id, user.username])), [references.users]);

    const load = useCallback(
        async (initial = false, announce = false) => {
            const requestVersion = ++requestVersionRef.current;
            if (initial) setLoading(true);
            else setRefreshing(true);
            setLoadError("");
            try {
                const result = await getAdminRuntimePolicySetting();
                const value = parseRuntimePolicySetting(result.setting);
                if (requestVersion !== requestVersionRef.current) return;
                const nextDraft = toPolicyDraft(value);
                setSavedSetting(value);
                setDraft(nextDraft);
                if (formReadyRef.current) form.setFieldsValue(nextDraft);
                setSaveError("");
                if (announce) message.success("已重新读取当前资源与策略配置");
            } catch (error) {
                if (requestVersion !== requestVersionRef.current) return;
                const errorMessage = error instanceof Error ? error.message : "读取资源与策略失败";
                setLoadError(errorMessage);
                if (!initial) message.error(errorMessage);
            } finally {
                if (requestVersion === requestVersionRef.current) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        },
        [form, message],
    );

    useEffect(() => {
        void load(true);
        return () => {
            requestVersionRef.current += 1;
        };
    }, [load]);

    useEffect(() => {
        if (draft) formReadyRef.current = true;
    }, [draft]);

    const dirtyFields = useMemo(() => {
        if (!savedSetting || !draft) return [];
        return allPolicyFields.filter((field) => readPolicyValue(savedSetting, field) !== readPolicyValue(draft, field));
    }, [draft, savedSetting]);
    const dirtyFieldKeys = useMemo(() => new Set(dirtyFields.map(policyFieldKey)), [dirtyFields]);
    const normalizedFieldSearch = fieldSearch.trim().toLocaleLowerCase("zh-CN");
    const visibleFieldsBySection = useMemo(
        () =>
            new Map(
                policySections.map((section) => [
                    section.id,
                    section.fields.filter((field) => {
                        if (changedOnly && !dirtyFieldKeys.has(policyFieldKey(field))) return false;
                        return !normalizedFieldSearch || policyFieldMatches(section, field, normalizedFieldSearch);
                    }),
                ]),
            ),
        [changedOnly, dirtyFieldKeys, normalizedFieldSearch],
    );
    const searchMode = normalizedFieldSearch.length > 0;
    const hasVisibleFields = policySections.some((section) => {
        const sectionActive = searchMode || section.id === activeSectionId;
        return sectionActive && (visibleFieldsBySection.get(section.id)?.length || 0) > 0;
    });
    const dirty = dirtyFields.length > 0;
    const busy = loading || refreshing || saving || resetting || presetLoading;
    const blocker = useBlocker(dirty && !saving && !resetting);

    useEffect(() => {
        const beforeUnload = (event: BeforeUnloadEvent) => {
            if (!dirty || saving || resetting) return;
            event.preventDefault();
        };
        window.addEventListener("beforeunload", beforeUnload);
        return () => window.removeEventListener("beforeunload", beforeUnload);
    }, [dirty, resetting, saving]);

    useEffect(() => {
        if (blocker.state !== "blocked" || navigationConfirmOpenRef.current) return;
        navigationConfirmOpenRef.current = true;
        navigationTriggerRef.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
        modal.confirm({
            title: "放弃资源与策略调整？",
            content: `当前有 ${dirtyFields.length} 项调整尚未保存，离开后暂存内容会丢失。`,
            okText: "放弃并离开",
            cancelText: "继续编辑",
            okButtonProps: { danger: true },
            onOk: () => {
                navigationConfirmOpenRef.current = false;
                navigationTriggerRef.current = null;
                blocker.proceed();
            },
            onCancel: () => {
                navigationConfirmOpenRef.current = false;
                blocker.reset();
                window.requestAnimationFrame(() => {
                    const fallback = document.querySelector<HTMLButtonElement>(".admin-runtime-policy-command-actions button");
                    const target = navigationTriggerRef.current?.isConnected ? navigationTriggerRef.current : fallback;
                    target?.focus();
                    navigationTriggerRef.current = null;
                });
            },
        });
    }, [blocker, dirtyFields.length, modal]);

    const resetDraft = () => {
        if (!savedSetting || busy) return;
        const nextDraft = toPolicyDraft(savedSetting);
        form.setFieldsValue(nextDraft);
        setDraft(nextDraft);
        setSaveError("");
        message.info("已撤销本页尚未保存的调整");
    };

    const resetField = (field: PolicyField) => {
        if (!savedSetting || !draft || busy) return;
        const value = readPolicyValue(savedSetting, field);
        const nextDraft = updatePolicyField(draft, field, value);
        form.setFieldsValue(nextDraft);
        setDraft(nextDraft);
        setSaveError("");
    };

    const requestRefresh = () => {
        if (!dirty) {
            void load(false, true);
            return;
        }
        modal.confirm({
            title: "放弃调整并重新读取？",
            content: `当前有 ${dirtyFields.length} 项调整尚未保存。重新读取会丢弃暂存内容，并以服务端当前配置为准。`,
            okText: "放弃并刷新",
            cancelText: "继续编辑",
            okButtonProps: { danger: true },
            onOk: () => load(false, true),
        });
    };

    const requestSelfMode = () => {
        modal.confirm({
            rootClassName: "admin-runtime-policy-confirm-modal",
            width: 580,
            icon: <AlertTriangle className="size-5" aria-hidden="true" />,
            title: "填入自用模式上限？",
            content: (
                <div className="admin-runtime-policy-confirm-copy">
                    <p>这会把全部 {totalPolicyFieldCount} 项配额、并发、频控和超时填到允许范围的高值，并把熔断等待缩短到 1 秒。</p>
                    <p>{dirty ? `当前 ${dirtyFields.length} 项暂存调整会被覆盖。` : "只会改动本页草稿，点击保存修改后生效。"}</p>
                </div>
            ),
            okText: "填入草稿",
            cancelText: "取消",
            onOk: async () => {
                setPresetLoading(true);
                try {
                    const result = await getAdminSelfUseRuntimePolicy();
                    const value = parseRuntimePolicySetting(result.setting);
                    const nextDraft = toPolicyDraft(value);
                    form.setFieldsValue(nextDraft);
                    setDraft(nextDraft);
                    setSaveError("");
                    message.info("已填入自用模式上限，点击保存修改后生效");
                } catch (error) {
                    const errorMessage = error instanceof Error ? error.message : "读取自用模式失败";
                    message.error(errorMessage);
                    throw error;
                } finally {
                    setPresetLoading(false);
                }
            },
        });
    };

    const requestReset = () => {
        if (!savedSetting?.configured || resetting) return;
        modal.confirm({
            rootClassName: "admin-runtime-policy-confirm-modal",
            width: 580,
            icon: <AlertTriangle className="size-5" aria-hidden="true" />,
            title: "恢复全部系统默认策略？",
            content: (
                <div className="admin-runtime-policy-confirm-copy">
                    <p>确认后会删除管理员保存的自定义策略，全部 {totalPolicyFieldCount} 项立即恢复系统默认值。</p>
                    {dirty ? <p>当前 {dirtyFields.length} 项未保存调整也会一并丢弃。</p> : null}
                </div>
            ),
            okText: "恢复系统默认",
            cancelText: "取消",
            okButtonProps: { danger: true },
            onOk: async () => {
                setResetting(true);
                setSaveError("");
                try {
                    const result = await resetAdminRuntimePolicySetting();
                    const value = parseRuntimePolicySetting(result.setting);
                    if (value.configured) throw new Error("服务端未确认已恢复系统默认策略，请刷新后核对");
                    const nextDraft = toPolicyDraft(value);
                    setSavedSetting(value);
                    setDraft(nextDraft);
                    form.setFieldsValue(nextDraft);
                    message.success("已恢复系统默认策略");
                } catch (error) {
                    const errorMessage = error instanceof Error ? error.message : "恢复系统默认策略失败";
                    setSaveError(`${errorMessage}。未自动重试，请重新读取当前配置后核对。`);
                    message.error(errorMessage);
                    throw error;
                } finally {
                    setResetting(false);
                }
            },
        });
    };

    const save = async () => {
        if (!draft || !dirty || saving) return;
        const values = await form.validateFields();
        const expected = toPolicyDraft(values);
        const relationshipError = validatePolicyRelationships(expected);
        if (relationshipError) {
            setSaveError(relationshipError);
            form.scrollToField(["resource", "storedFileGB"], { behavior: "smooth", block: "center" });
            throw new Error(relationshipError);
        }
        setSaving(true);
        setSaveError("");
        try {
            const result = await updateAdminRuntimePolicySetting(expected);
            const value = parseRuntimePolicySetting(result.setting);
            if (!samePolicy(value, expected)) throw new Error("服务端返回的策略与本次保存内容不一致，请刷新后核对");
            const nextDraft = toPolicyDraft(value);
            setSavedSetting(value);
            setDraft(nextDraft);
            form.setFieldsValue(nextDraft);
            message.success("资源与策略已保存并即时生效");
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "保存资源与策略失败";
            setSaveError(`${errorMessage}。未自动重试，请重新读取当前配置后再决定是否保存。`);
            message.error(errorMessage);
            throw error;
        } finally {
            setSaving(false);
        }
    };

    const submitSave = async () => {
        if (!savedSetting || !draft || !dirty || busy) return;
        try {
            await save();
        } catch {
            // 表单与业务错误已在 save 中就地提示。
        }
    };

    const moreMenuItems: MenuProps["items"] = [
        { key: "refresh", icon: <RefreshCw className="size-4" aria-hidden="true" />, label: "刷新状态", disabled: saving || resetting || presetLoading },
        { key: "self", icon: <InfinityIcon className="size-4" aria-hidden="true" />, label: "填入自用模式草稿", disabled: saving || resetting || refreshing },
        ...(savedSetting?.configured ? ([{ type: "divider" }, { key: "reset", danger: true, icon: <RotateCcw className="size-4" aria-hidden="true" />, label: "恢复系统默认" }] satisfies MenuProps["items"]) : []),
    ];

    const runMoreAction: MenuProps["onClick"] = ({ key }) => {
        if (key === "refresh") requestRefresh();
        else if (key === "self") requestSelfMode();
        else if (key === "reset") requestReset();
    };

    if (loading && !draft) {
        return (
            <AdminPageFrame title="资源与策略" description="账号配额、任务调度与请求安全策略" scroll>
                <div className="admin-settings-stack admin-runtime-policy" aria-label="正在读取资源与策略配置" role="status">
                    <div className="admin-runtime-policy-command-bar">
                        <Skeleton active title={{ width: 190 }} paragraph={false} />
                    </div>
                    <div className="admin-runtime-policy-workspace-controls">
                        <div className="admin-runtime-policy-workspace-toolbar">
                            <Skeleton.Input active block />
                        </div>
                    </div>
                    <div className="admin-runtime-policy-loading-card">
                        <Skeleton active paragraph={{ rows: 8 }} />
                    </div>
                </div>
            </AdminPageFrame>
        );
    }

    if (!draft || !savedSetting) {
        return (
            <AdminPageFrame title="资源与策略" description="账号配额、任务调度与请求安全策略" scroll>
                <div className="admin-settings-stack admin-runtime-policy">
                    <div className="admin-runtime-policy-load-error" role="alert">
                        <span className="admin-runtime-policy-load-error-icon">
                            <AlertTriangle className="size-5" aria-hidden="true" />
                        </span>
                        <div>
                            <h2>无法读取资源与策略配置</h2>
                            <p>{loadError || "当前没有可显示的配置，请稍后重试。"}</p>
                        </div>
                        <Button icon={<RefreshCw className="size-4" />} loading={loading} onClick={() => void load(true)}>
                            重新读取
                        </Button>
                    </div>
                </div>
            </AdminPageFrame>
        );
    }

    const updateActor = savedSetting.updatedBy ? userNameById.get(savedSetting.updatedBy) || savedSetting.updatedBy : "";
    const updateDetail = savedSetting.configured ? `${formatTime(savedSetting.updatedAt)}${updateActor ? ` · ${updateActor}` : ""}` : "尚未由管理员保存，使用系统默认值";
    return (
        <AdminPageFrame title="资源与策略" description="账号配额、任务调度与请求安全策略" scroll>
            <Form
                form={form}
                initialValues={draft}
                layout="vertical"
                requiredMark={false}
                disabled={busy}
                onValuesChange={(_, values) => {
                    setDraft(toPolicyDraft(values));
                    setSaveError("");
                }}
            >
                <div className="admin-settings-stack admin-runtime-policy">
                    <div className={cn("admin-runtime-policy-command-bar", dirty && "is-dirty")}>
                        <div className="admin-runtime-policy-command-copy" aria-live="polite">
                            <span className="admin-runtime-policy-command-icon">
                                <ShieldCheck className="size-4" aria-hidden="true" />
                            </span>
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <strong>{dirty ? `${dirtyFields.length} 项调整待保存` : "资源与策略状态已同步"}</strong>
                                    <AdminStatusBadge label={dirty ? "尚未生效" : savedSetting.configured ? "管理员配置" : "系统默认"} tone={dirty ? "warning" : savedSetting.configured ? "success" : "neutral"} />
                                </div>
                                <p>{dirty ? "当前调整只在本页暂存；点击保存修改后才会影响运行中的业务。" : updateDetail}</p>
                            </div>
                        </div>
                        <div className="admin-runtime-policy-command-actions">
                            <Button icon={<RotateCcw className="size-4" />} disabled={!dirty || busy} onClick={resetDraft}>
                                撤销改动
                            </Button>
                            <Button type="primary" icon={<Save className="size-4" />} loading={saving} disabled={!dirty || busy} onClick={() => void submitSave()}>
                                保存修改
                            </Button>
                            <Dropdown menu={{ items: moreMenuItems, onClick: runMoreAction }} trigger={["click"]} placement="bottomRight">
                                <Button icon={<MoreHorizontal className="size-4" />} disabled={busy} aria-label="更多资源与策略操作">
                                    更多
                                </Button>
                            </Dropdown>
                        </div>
                    </div>

                    {loadError || saveError ? (
                        <div className="admin-runtime-policy-inline-alert" role="alert">
                            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                            <span>{saveError || `${loadError}。页面仍显示上一次成功读取的配置。`}</span>
                        </div>
                    ) : null}

                    <div className="admin-runtime-policy-workspace-controls">
                        <div className="admin-runtime-policy-workspace-toolbar">
                            <Input
                                aria-label="搜索资源与策略参数"
                                allowClear
                                autoComplete="off"
                                prefix={<Search className="size-4" aria-hidden="true" />}
                                value={fieldSearch}
                                placeholder="搜索参数名称、说明或单位"
                                onChange={(event) => setFieldSearch(event.target.value)}
                            />
                            <label className="admin-runtime-policy-changed-filter">
                                <Switch size="small" checked={changedOnly} disabled={!dirty && !changedOnly} onChange={setChangedOnly} />
                                <span>仅看已修改</span>
                            </label>
                        </div>
                        <nav className="admin-runtime-policy-tabs" aria-label="策略分类">
                            {policySections.map((section) => {
                                const changedCount = section.fields.filter((field) => dirtyFieldKeys.has(policyFieldKey(field))).length;
                                const active = !searchMode && section.id === activeSectionId;
                                return (
                                    <button
                                        key={section.id}
                                        type="button"
                                        className={cn("admin-runtime-policy-tab", active && "is-active")}
                                        aria-pressed={active}
                                        onClick={() => {
                                            setActiveSectionId(section.id);
                                            setFieldSearch("");
                                        }}
                                    >
                                        <span>{section.shortTitle}</span>
                                        <small>{section.fields.length}</small>
                                        {changedCount > 0 ? <em>已改 {changedCount}</em> : null}
                                    </button>
                                );
                            })}
                        </nav>
                    </div>

                    <div className="admin-runtime-policy-panels">
                        {policySections.map((section) => {
                            const visibleFields = visibleFieldsBySection.get(section.id) || [];
                            const sectionVisible = (searchMode || section.id === activeSectionId) && visibleFields.length > 0;
                            return (
                                <div key={section.id} id={section.id} className="admin-settings-anchor admin-runtime-policy-anchor" hidden={!sectionVisible}>
                                    <PolicySection
                                        {...section}
                                        fields={section.fields}
                                        visibleFieldKeys={new Set(visibleFields.map(policyFieldKey))}
                                        searchMode={searchMode}
                                        matchCount={visibleFields.length}
                                        savedSetting={savedSetting}
                                        draft={draft}
                                        disabled={busy}
                                        onResetField={resetField}
                                    />
                                </div>
                            );
                        })}
                        {!hasVisibleFields ? (
                            <div className="admin-runtime-policy-empty" role="status">
                                <Search className="size-5" aria-hidden="true" />
                                <strong>{changedOnly && !dirty ? "当前没有待保存的修改" : "没有匹配的策略参数"}</strong>
                                <p>{changedOnly ? "关闭“仅看已修改”后可继续浏览全部参数。" : "请尝试参数名称、说明文字或单位。"}</p>
                            </div>
                        ) : null}
                    </div>
                </div>
            </Form>
        </AdminPageFrame>
    );
}

function PolicySection({
    icon,
    title,
    description,
    fields,
    status,
    visibleFieldKeys,
    searchMode,
    matchCount,
    savedSetting,
    draft,
    disabled,
    onResetField,
}: PolicySectionDefinition & {
    visibleFieldKeys: Set<string>;
    searchMode: boolean;
    matchCount: number;
    savedSetting: RuntimePolicySetting;
    draft: RuntimePolicyDraft;
    disabled: boolean;
    onResetField: (field: PolicyField) => void;
}) {
    const sectionStatus = searchMode ? (
        <div className="admin-runtime-policy-section-status">
            {status}
            <AdminStatusBadge label={`${matchCount} 项匹配`} tone="info" />
        </div>
    ) : (
        status
    );
    return (
        <SettingsSectionCard layout="stacked" icon={icon} title={title} description={description} status={sectionStatus}>
            <div className="admin-runtime-policy-field-grid">
                {fields.map((field) => {
                    const inputId = `admin-runtime-policy-${field.group}-${field.name}`;
                    const min = field.min ?? 1;
                    const fieldKey = policyFieldKey(field);
                    const dirty = readPolicyValue(savedSetting, field) !== readPolicyValue(draft, field);
                    const originalValue = readPolicyValue(savedSetting, field);
                    const currentValue = readPolicyValue(draft, field);
                    return (
                        <Form.Item
                            key={fieldKey}
                            className={cn("admin-runtime-policy-field", dirty && "is-dirty")}
                            hidden={!visibleFieldKeys.has(fieldKey)}
                            label={
                                <span className="admin-runtime-policy-field-copy">
                                    <span className="admin-runtime-policy-field-heading">
                                        <strong>{field.label}</strong>
                                        {dirty ? <em>已修改</em> : null}
                                    </span>
                                    <small>{field.extra}</small>
                                    {dirty ? (
                                        <span className="admin-runtime-policy-field-comparison">
                                            原 {formatPolicyValue(originalValue, field.unit)} → 当前 {formatPolicyValue(currentValue, field.unit)}
                                        </span>
                                    ) : null}
                                </span>
                            }
                            htmlFor={inputId}
                            name={[field.group, field.name]}
                            rules={[
                                { required: true, message: `请填写${field.label}` },
                                { type: "number", min, max: field.max, message: `${field.label}必须是 ${min}-${field.max} 的整数` },
                            ]}
                        >
                            <PolicyNumberControl inputId={inputId} label={field.label} unit={field.unit} min={min} max={field.max} disabled={disabled} dirty={dirty} onReset={() => onResetField(field)} />
                        </Form.Item>
                    );
                })}
            </div>
        </SettingsSectionCard>
    );
}

function PolicyNumberControl({ value, onChange, inputId, label, unit, min, max, disabled, dirty, onReset }: PolicyNumberControlProps) {
    return (
        <div className="admin-runtime-policy-number-control">
            <InputNumber<number> id={inputId} min={min} max={max} precision={0} value={value} disabled={disabled} aria-label={label} onChange={onChange} />
            <span className="admin-runtime-policy-number-unit" aria-hidden="true">
                {unit}
            </span>
            <Button type="text" size="small" className="admin-runtime-policy-field-reset" icon={<RotateCcw className="size-3.5" aria-hidden="true" />} disabled={!dirty || disabled} aria-label="撤销此项改动" title="撤销此项改动" onClick={onReset} />
        </div>
    );
}

function toPolicyDraft(value: RuntimePolicyDraft): RuntimePolicyDraft {
    return { resource: { ...value.resource }, storage: { ...value.storage }, task: { ...value.task }, request: { ...value.request } };
}

function readPolicyValue(value: RuntimePolicyDraft, field: PolicyField) {
    return Number((value[field.group] as unknown as Record<string, unknown>)?.[field.name]);
}

function policyFieldKey(field: PolicyField) {
    return `${field.group}.${field.name}`;
}

function policyFieldMatches(section: PolicySectionDefinition, field: PolicyField, query: string) {
    return [section.title, section.shortTitle, field.label, field.extra, field.unit].some((value) => value.toLocaleLowerCase("zh-CN").includes(query));
}

function updatePolicyField(value: RuntimePolicyDraft, field: PolicyField, nextValue: number): RuntimePolicyDraft {
    return {
        ...value,
        [field.group]: {
            ...value[field.group],
            [field.name]: nextValue,
        },
    } as RuntimePolicyDraft;
}

function readDraftNumber(value: RuntimePolicyDraft, group: PolicyGroup, name: string) {
    return Number((value[group] as unknown as Record<string, unknown>)?.[name]);
}

function samePolicy(left: RuntimePolicyDraft, right: RuntimePolicyDraft) {
    return allPolicyFields.every((field) => readPolicyValue(left, field) === readPolicyValue(right, field));
}

function parseRuntimePolicySetting(value: RuntimePolicySetting): RuntimePolicySetting {
    if (!value || typeof value !== "object") throw new Error("服务端返回的资源与策略格式无效");
    for (const field of allPolicyFields) {
        const fieldValue = readPolicyValue(value, field);
        const min = field.min ?? 1;
        if (!Number.isInteger(fieldValue) || fieldValue < min || fieldValue > field.max) throw new Error(`服务端返回的“${field.label}”无效`);
    }
    if (typeof value.configured !== "boolean") throw new Error("服务端未返回有效的配置来源状态");
    return value;
}

function validatePolicyRelationships(value: RuntimePolicyDraft) {
    const accountCapacityMB = readDraftNumber(value, "resource", "storedFileGB") * 1024;
    const oversized = resourceFields.slice(0, 3).find((field) => readPolicyValue(value, field) > accountCapacityMB);
    return oversized ? `${oversized.label}不能大于账号文件总量` : "";
}

function formatPolicyValue(value: number, unit: string) {
    return `${formatNumber(value)} ${unit}`;
}
function formatNumber(value: number) {
    return Number.isFinite(value) ? new Intl.NumberFormat("zh-CN").format(value) : "--";
}
function formatTime(value?: string) {
    if (!value) return "--";
    const time = new Date(value);
    if (!Number.isFinite(time.getTime()) || time.getUTCFullYear() <= 1) return "--";
    return time.toLocaleString("zh-CN", { hour12: false });
}
