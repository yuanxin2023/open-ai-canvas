import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { App, Button, Skeleton } from "antd";
import { Switch } from "@/pages/admin/ui/controls";
import { AlertTriangle, BookOpenCheck, Clapperboard, Coins, ListChecks, MonitorCog, PlugZap, RadioTower, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import { getAdminFeatureAvailability, updateAdminFeatureAvailability } from "@/services/api/auth";
import { useUserStore, type FeatureAvailability, type HomeHallMode } from "@/stores/use-user-store";
import { AdminStatusBadge } from "./admin-ui";
import { InspirationFeedRow } from "./inspiration-feed-row";
import "./feature-availability-panel.css";

type FeatureKey =
    | "ecommerceEnabled"
    | "ecommerceVideoEnabled"
    | "shortDramaEnabled"
    | "taskCenterEnabled"
    | "creditsEnabled"
    | "teamsEnabled"
    | "customChannelsEnabled"
    | "frontendModelsEnabled"
    | "skillLibraryEnabled"
    | "pluginCenterEnabled"
    | "systemPluginsVisibleToUsers"
    | "inspirationSourcesVisible"
    | "imageWorkbenchEnabled"
    | "videoWorkbenchEnabled"
    | "inspirationHallEnabled"
    | "inspirationGalleryEnabled"
    | "userFeedbackEnabled";
type FeatureChangeCopy = {
    title: string;
    operation: string;
    userImpact: string;
    okText: string;
};
type FeatureRow = {
    key: FeatureKey;
    section: "creation" | "entrances" | "plugins" | "models" | "billing";
    title: string;
    description: string;
    icon: ReactNode;
    dependsOn?: FeatureKey;
    changeCopy: {
        enabled: FeatureChangeCopy;
        disabled: FeatureChangeCopy;
    };
};

const editableFeatureKeys: FeatureKey[] = [
    "ecommerceEnabled",
    "ecommerceVideoEnabled",
    "shortDramaEnabled",
    "taskCenterEnabled",
    "creditsEnabled",
    "teamsEnabled",
    "customChannelsEnabled",
    "frontendModelsEnabled",
    "skillLibraryEnabled",
    "pluginCenterEnabled",
    "systemPluginsVisibleToUsers",
    "inspirationSourcesVisible",
    "imageWorkbenchEnabled",
    "videoWorkbenchEnabled",
    "inspirationHallEnabled",
    "inspirationGalleryEnabled",
    "userFeedbackEnabled",
];

const allFeatureRows: FeatureRow[] = [
    {
        key: "teamsEnabled",
        section: "creation",
        title: "团队空间",
        description: "开放团队、成员邀请、素材共享与独立团队积分账户；关闭后保留历史数据。",
        icon: <MonitorCog className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认开启团队空间？", operation: "开放团队与成员协作入口。", userImpact: "团队使用独立积分账户，个人余额与账单保留。", okText: "确认开启" },
            disabled: { title: "确认关闭团队空间？", operation: "关闭团队空间入口。", userImpact: "团队成员、积分与作品保留，重新开启后可继续使用。", okText: "确认关闭" },
        },
    },
    {
        key: "ecommerceEnabled",
        section: "creation",
        title: "电商创作",
        description: "允许新建商品创作、策划和图片生成；关闭后保留历史项目与作品。",
        icon: <Sparkles className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认开启电商创作？", operation: "开放商品创作、策划和图片生成。", userImpact: "用户可提交新的电商创作任务，继续遵守积分、模型权限和配额规则。", okText: "确认开启" },
            disabled: { title: "确认关闭电商创作？", operation: "停止新的电商创作与策划任务。", userImpact: "已有项目与作品保留，商品视频同时受电商创作开关限制。", okText: "确认关闭" },
        },
    },
    {
        key: "ecommerceVideoEnabled",
        section: "creation",
        title: "商品视频",
        description: "允许从电商商品图片创建视频；同时需要电商创作与通用视频能力开放。",
        icon: <Clapperboard className="size-4" aria-hidden="true" />,
        dependsOn: "ecommerceEnabled",
        changeCopy: {
            enabled: { title: "确认开启商品视频？", operation: "开放电商商品图片生成视频。", userImpact: "用户可创建商品视频任务，仍需电商创作及相关视频能力开放，并按现有规则计费。", okText: "确认开启" },
            disabled: { title: "确认关闭商品视频？", operation: "停止新建商品视频任务。", userImpact: "历史商品视频保留，不改变电商图片创作的开放状态。", okText: "确认关闭" },
        },
    },
    {
        key: "shortDramaEnabled",
        section: "creation",
        title: "短剧创作",
        description: "开放短剧入口、项目列表与项目详情。关闭不删除已有项目。",
        icon: <Clapperboard className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: {
                title: "确认开启短剧创作？",
                operation: "开放短剧创作入口、项目列表和项目详情。",
                userImpact: "普通用户将可以进入短剧工作区，并访问已有短剧项目。",
                okText: "确认开启",
            },
            disabled: {
                title: "确认关闭短剧创作？",
                operation: "关闭短剧创作入口、项目列表和项目详情，但不会删除已有项目。",
                userImpact: "普通用户将无法进入短剧工作区；重新开启后可以继续访问原有项目。",
                okText: "确认关闭",
            },
        },
    },
    {
        key: "taskCenterEnabled",
        section: "entrances",
        title: "任务中心",
        description: "开放任务记录页面。关闭不会停止生成任务。",
        icon: <ListChecks className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: {
                title: "确认开启任务中心？",
                operation: "开放任务记录页面。",
                userImpact: "普通用户将可以查看生成任务的状态、记录和结果。",
                okText: "确认开启",
            },
            disabled: {
                title: "确认关闭任务中心？",
                operation: "关闭任务记录页面，但不会停止正在执行或排队中的生成任务。",
                userImpact: "普通用户将无法进入任务中心查看任务进度和历史记录。",
                okText: "确认关闭",
            },
        },
    },
    {
        key: "creditsEnabled",
        section: "billing",
        title: "积分计费",
        description: "控制积分中心弹窗及新任务的积分预授权与结算。",
        icon: <Coins className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: {
                title: "确认开启积分计费？",
                operation: "开启积分中心，以及新任务和系统渠道请求的积分预授权与结算。",
                userImpact: "普通用户提交相关任务时将按当前计费规则冻结并扣减积分，积分不足可能无法提交。",
                okText: "确认开启",
            },
            disabled: {
                title: "确认关闭积分计费？",
                operation: "新任务和系统渠道请求将不再扣减积分；已经冻结的计费订单仍按原规则结算，已有余额和流水继续保留。",
                userImpact: "普通用户将不再看到积分中心入口，新提交的相关任务不再执行积分预授权。",
                okText: "确认关闭",
            },
        },
    },
    {
        key: "customChannelsEnabled",
        section: "models",
        title: "自定义渠道",
        description: "允许用户配置并使用自己的模型渠道。",
        icon: <RadioTower className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: {
                title: "确认开启自定义渠道？",
                operation: "允许普通用户配置并使用自己的模型渠道。",
                userImpact: "用户需要自行维护渠道地址和密钥；渠道配置错误或上游异常可能导致生成失败。",
                okText: "确认开启",
            },
            disabled: {
                title: "确认关闭自定义渠道？",
                operation: "停止向普通用户开放自定义渠道配置和调用能力。",
                userImpact: "用户将无法选择或调用自己的模型渠道，相关生成请求需要改用系统提供的模型。",
                okText: "确认关闭",
            },
        },
    },
    {
        key: "skillLibraryEnabled",
        section: "entrances",
        title: "用户技能库",
        description: "开放技能库入口、技能管理及创作中的技能调用能力。关闭不删除已有技能。",
        icon: <BookOpenCheck className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: {
                title: "确认开启用户技能库？",
                operation: "开放用户技能库入口、技能管理接口和创作中的技能调用能力。",
                userImpact: "普通用户将可以浏览、安装、管理并在创作与 Agent 中使用技能。",
                okText: "确认开启",
            },
            disabled: {
                title: "确认关闭用户技能库？",
                operation: "关闭技能库入口、技能管理接口和新运行中的技能调用，但保留已有技能与历史记录。",
                userImpact: "普通用户将无法进入或调用技能库；重新开启后可继续使用原有技能。",
                okText: "确认关闭",
            },
        },
    },
    {
        key: "inspirationHallEnabled",
        section: "entrances",
        title: "灵感大厅",
        description: "开放创作首页的灵感大厅，登录用户与游客均可浏览；收藏和个人管理需登录，保留个人提示词入口。",
        icon: <Sparkles className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认开启灵感大厅？", operation: "开放灵感大厅入口。", userImpact: "用户可以浏览和使用灵感大厅内容。", okText: "确认开启" },
            disabled: { title: "确认关闭灵感大厅？", operation: "关闭灵感大厅入口。", userImpact: "已有个人提示词与创作记录保留。", okText: "确认关闭" },
        },
    },
    {
        key: "inspirationGalleryEnabled",
        section: "entrances",
        title: "灵感画廊",
        description: "开放创作首页的灵感画廊，不影响已有创作。",
        icon: <Sparkles className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认开启灵感画廊？", operation: "开放灵感画廊入口。", userImpact: "用户可以浏览灵感画廊作品。", okText: "确认开启" },
            disabled: { title: "确认关闭灵感画廊？", operation: "关闭灵感画廊入口。", userImpact: "已有素材和作品保留。", okText: "确认关闭" },
        },
    },
    {
        key: "userFeedbackEnabled",
        section: "entrances",
        title: "用户反馈",
        description: "在设置中开放我的反馈，保留现有客服入口，提交前可选择是否附带诊断。",
        icon: <BookOpenCheck className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认开启用户反馈？", operation: "开放文字、图片和视频反馈及本人历史。", userImpact: "诊断不含地址查询参数和画布标识；管理员须具备独立反馈权限才能处理。", okText: "确认开启" },
            disabled: { title: "确认关闭用户反馈？", operation: "隐藏设置入口并停止新提交和附件上传。", userImpact: "已有反馈、附件和站内答复保留，后台仍可处理。", okText: "确认关闭" },
        },
    },
    {
        key: "inspirationSourcesVisible",
        section: "entrances",
        title: "素材来源署名",
        description: "显示创作首页的素材来源说明；关闭后隐藏该面板。",
        icon: <Sparkles className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认显示素材来源？", operation: "显示素材来源说明。", userImpact: "用户可以查看素材来源说明。", okText: "确认显示" },
            disabled: { title: "确认隐藏素材来源？", operation: "隐藏素材来源说明。", userImpact: "已有内容保留，来源说明面板隐藏。", okText: "确认隐藏" },
        },
    },
    {
        key: "imageWorkbenchEnabled",
        section: "creation",
        title: "图片生成",
        description: "开放生图入口并允许创建新的工作台图片任务；关闭不删除结果和历史。",
        icon: <Sparkles className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认开启图片生成？", operation: "开放独立图片工作台及其任务接口。", userImpact: "用户可以主动提交图片任务，继续遵守现有积分与配额规则。", okText: "确认开启" },
            disabled: { title: "确认关闭图片生成？", operation: "关闭独立图片工作台入口和接口。", userImpact: "已有任务、结果和历史保留；创作首页与自由画布继续使用各自规则。", okText: "确认关闭" },
        },
    },
    {
        key: "videoWorkbenchEnabled",
        section: "creation",
        title: "视频生成",
        description: "开放视频入口并允许创建新的工作台视频任务；关闭不删除结果和历史。",
        icon: <Clapperboard className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: { title: "确认开启视频生成？", operation: "开放独立视频工作台及其任务接口。", userImpact: "用户可以主动提交视频任务，继续遵守现有积分与配额规则。", okText: "确认开启" },
            disabled: { title: "确认关闭视频生成？", operation: "关闭独立视频工作台入口和接口。", userImpact: "已有任务、结果和历史保留；创作首页与自由画布继续使用各自规则。", okText: "确认关闭" },
        },
    },
    {
        key: "pluginCenterEnabled",
        section: "plugins",
        title: "插件中心",
        description: "开放插件中心及插件调用能力。",
        icon: <PlugZap className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: {
                title: "确认开启插件中心？",
                operation: "开放插件中心及插件调用能力；系统插件是否展示仍由下一项配置决定。",
                userImpact: "普通用户将可以进入插件中心，并使用对其开放的插件能力。",
                okText: "确认开启",
            },
            disabled: {
                title: "确认关闭插件中心？",
                operation: "关闭插件中心入口及插件调用能力，系统插件可见性配置将暂时不生效。",
                userImpact: "普通用户将无法进入插件中心或调用插件；重新开启后仍按原可见性配置生效。",
                okText: "确认关闭",
            },
        },
    },
    {
        key: "systemPluginsVisibleToUsers",
        section: "plugins",
        title: "系统插件可见性",
        description: "向普通用户展示系统协议插件和管理员上传插件。",
        icon: <ShieldCheck className="size-4" aria-hidden="true" />,
        dependsOn: "pluginCenterEnabled",
        changeCopy: {
            enabled: {
                title: "确认向用户展示系统插件？",
                operation: "在已开放的插件中心展示系统协议插件和管理员上传的插件。",
                userImpact: "普通用户将可以发现并使用这些系统插件，具体能力取决于插件自身配置。",
                okText: "确认展示",
            },
            disabled: {
                title: "确认隐藏系统插件？",
                operation: "停止向普通用户展示系统协议插件和管理员上传的插件。",
                userImpact: "普通用户将无法发现或使用这些系统插件，管理员侧的插件配置不会被删除。",
                okText: "确认隐藏",
            },
        },
    },
    {
        key: "frontendModelsEnabled",
        section: "models",
        title: "前台模型目录",
        description: "选择前台模型目录，或直接使用系统渠道中的模型。",
        icon: <Sparkles className="size-4" aria-hidden="true" />,
        changeCopy: {
            enabled: {
                title: "确认切换为前台模型目录？",
                operation: "用户选模型时将读取后台已开放的前台模型目录。",
                userImpact: "普通用户只能选择前台目录中已配置并开放的模型；请先确认目录中存在可用模型。",
                okText: "确认切换",
            },
            disabled: {
                title: "确认切换为系统渠道？",
                operation: "用户选模型时将直接读取系统渠道中配置的模型，前台模型配置继续保留。",
                userImpact: "普通用户看到的模型来源和可选范围会立即变化，原前台模型目录将暂时不再使用。",
                okText: "确认切换",
            },
        },
    },
];

const creationFeatureRows = allFeatureRows.filter((row) => row.section === "creation");
const entranceFeatureRows = allFeatureRows.filter((row) => row.section === "entrances");
const pluginFeatureRows = allFeatureRows.filter((row) => row.section === "plugins");
const featureByKey = new Map(allFeatureRows.map((item) => [item.key, item]));

export default function FeatureAvailabilityPanel() {
    const { message, modal } = App.useApp();
    const setGlobalFeatures = useUserStore((state) => state.setFeatures);
    const [savedFeatures, setSavedFeatures] = useState<FeatureAvailability | null>(null);
    const [draftFeatures, setDraftFeatures] = useState<FeatureAvailability | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [saveError, setSaveError] = useState("");
    const requestVersionRef = useRef(0);

    const load = useCallback(
        async (initial = false, announce = false) => {
            const requestVersion = ++requestVersionRef.current;
            if (initial) setLoading(true);
            else setRefreshing(true);
            setLoadError("");
            try {
                const result = await getAdminFeatureAvailability();
                const value = parseFeatureAvailability(result.features);
                if (requestVersion !== requestVersionRef.current) return;
                setSavedFeatures(value);
                setDraftFeatures(value);
                setGlobalFeatures(value);
                setSaveError("");
                if (announce) message.success("已重新读取当前功能状态");
            } catch (error) {
                if (requestVersion !== requestVersionRef.current) return;
                const errorMessage = error instanceof Error ? error.message : "读取功能开放配置失败";
                setLoadError(errorMessage);
                if (!initial) message.error(errorMessage);
            } finally {
                if (requestVersion === requestVersionRef.current) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        },
        [message, setGlobalFeatures],
    );

    useEffect(() => {
        void load(true);
        return () => {
            requestVersionRef.current += 1;
        };
    }, [load]);

    const saveFeatures = async (expected: FeatureAvailability, successMessage: string) => {
        setSaving(true);
        setSaveError("");
        try {
            const result = await updateAdminFeatureAvailability(toEditablePayload(expected));
            const value = parseFeatureAvailability(result.features);
            if (!sameEditableFeatures(value, expected)) throw new Error("服务端返回的功能状态与本次保存内容不一致，请重新读取后核对");
            setSavedFeatures(value);
            setDraftFeatures(value);
            setGlobalFeatures(value);
            message.success(successMessage);
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "保存功能开放配置失败";
            setSaveError(`${errorMessage}。配置保持修改前状态。`);
            message.error(errorMessage);
        } finally {
            setSaving(false);
        }
    };

    const setFeature = async (key: FeatureKey, enabled: boolean) => {
        if (!savedFeatures || saving || savedFeatures[key] === enabled) return;
        await saveFeatures({ ...savedFeatures, [key]: enabled }, `${featureByKey.get(key)?.title || "功能"}已${enabled ? "开启" : "关闭"}`);
    };

    const setHomeHallMode = async (mode: HomeHallMode) => {
        if (!savedFeatures || saving || savedFeatures.homeHallMode === mode) return;
        await saveFeatures({ ...savedFeatures, homeHallMode: mode }, "首页内容模式已更新");
    };

    const requestFeatureChange = (key: FeatureKey, enabled: boolean) => {
        if (!savedFeatures || saving || savedFeatures[key] === enabled) return;
        const row = featureByKey.get(key);
        if (!row) return;
        const copy = row.changeCopy[enabled ? "enabled" : "disabled"];
        modal.confirm({
            title: copy.title,
            content: (
                <div className="space-y-3">
                    <p>
                        <strong>操作效果：</strong>
                        {copy.operation}
                    </p>
                    <p>
                        <strong>前端用户影响：</strong>
                        {copy.userImpact}
                    </p>
                </div>
            ),
            okText: copy.okText,
            cancelText: "取消",
            okButtonProps: enabled ? undefined : { danger: true },
            onOk: () => setFeature(key, enabled),
        });
    };

    if (loading && !draftFeatures) {
        return (
            <div className="admin-settings-stack admin-feature-availability" aria-label="正在读取功能开放配置" role="status">
                <div className="admin-feature-command-bar">
                    <Skeleton active title={{ width: 180 }} paragraph={false} />
                </div>
                <div className="admin-feature-board is-loading">
                    {Array.from({ length: 2 }).map((_, index) => (
                        <div key={index} className="admin-feature-domain">
                            <Skeleton active title={{ width: 120 }} paragraph={{ rows: 3 }} />
                        </div>
                    ))}
                </div>
                <div className="admin-feature-loading-card">
                    <Skeleton active paragraph={{ rows: 2 }} />
                </div>
            </div>
        );
    }

    if (!draftFeatures || !savedFeatures) {
        return (
            <div className="admin-settings-stack admin-feature-availability">
                <div className="admin-feature-load-error" role="alert">
                    <span className="admin-feature-load-error-icon">
                        <AlertTriangle className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                        <h2>无法读取功能开放配置</h2>
                        <p>{loadError || "当前没有可显示的配置，请稍后重试。"}</p>
                    </div>
                    <Button icon={<RefreshCw className="size-4" />} loading={loading} onClick={() => void load(true)}>
                        重新读取
                    </Button>
                </div>
            </div>
        );
    }

    const enabledCreationFeatures = creationFeatureRows.filter((row) => effectiveFeatureValue(draftFeatures, row.key)).length;
    const enabledEntranceFeatures = entranceFeatureRows.filter((row) => effectiveFeatureValue(draftFeatures, row.key)).length;
    const enabledPluginFeatures = pluginFeatureRows.filter((row) => effectiveFeatureValue(draftFeatures, row.key)).length;
    const renderFeatureRows = (rows: FeatureRow[]) => rows.map((row) => <FeatureSettingRow key={row.key} row={row} saved={savedFeatures} draft={draftFeatures} saving={saving} onChange={requestFeatureChange} />);

    return (
        <div className="admin-settings-stack admin-feature-availability is-compact-layout">
            <div className="admin-feature-command-bar">
                <div className="admin-feature-command-copy" aria-live="polite">
                    <div className="flex flex-wrap items-center gap-2">
                        <strong>{saving ? "正在保存更改" : "逐项确认，立即生效"}</strong>
                        <AdminStatusBadge label={saving ? "提交中" : savedFeatures.configured ? "服务端配置" : "系统默认"} tone={saving ? "warning" : "neutral"} />
                    </div>
                </div>
                <div className="admin-feature-command-actions">
                    <Button icon={<RefreshCw className="size-4" />} loading={refreshing} disabled={saving} onClick={() => void load(false, true)}>
                        刷新状态
                    </Button>
                </div>
            </div>

            {loadError || saveError ? (
                <div className="admin-feature-inline-alert" role="alert">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    <span>{saveError || `${loadError}。页面仍显示上一次成功读取的状态。`}</span>
                </div>
            ) : null}

            <div className="admin-feature-board" aria-label="功能开放控制台">
                <div className="admin-feature-column">
                    <FeatureDomainPanel
                        title="创作工作区"
                        description="独立工作区入口与任务提交能力"
                        icon={<MonitorCog className="size-4" aria-hidden="true" />}
                        status={<AdminStatusBadge label={`${enabledCreationFeatures}/${creationFeatureRows.length} 开放`} tone="neutral" />}
                    >
                        {renderFeatureRows(creationFeatureRows)}
                    </FeatureDomainPanel>
                    <FeatureDomainPanel
                        title="用户入口与展示"
                        description="任务、技能、反馈与首页内容"
                        icon={<BookOpenCheck className="size-4" aria-hidden="true" />}
                        status={<AdminStatusBadge label={`${enabledEntranceFeatures}/${entranceFeatureRows.length} 开放`} tone="neutral" />}
                    >
                        {renderFeatureRows(entranceFeatureRows)}
                        <HomeHallModeRow
                            draft={draftFeatures}
                            saving={saving}
                            onChange={(mode) => {
                                if (mode === savedFeatures.homeHallMode) return;
                                modal.confirm({
                                    title: "确认切换首页内容模式？",
                                    content: "切换发现广场、灵感大厅或双标签展示；已有画布和灵感数据保留，灵感大厅仍受独立开放开关控制。",
                                    okText: "确认切换",
                                    cancelText: "取消",
                                    onOk: () => setHomeHallMode(mode),
                                });
                            }}
                        />
                    </FeatureDomainPanel>
                </div>

                <div className="admin-feature-column">
                    <FeatureDomainPanel
                        title="插件开放范围"
                        description="先开放插件中心，再决定系统插件是否可见"
                        icon={<PlugZap className="size-4" aria-hidden="true" />}
                        status={<AdminStatusBadge label={`${enabledPluginFeatures}/2 生效`} tone={enabledPluginFeatures === 2 ? "success" : "neutral"} />}
                    >
                        {renderFeatureRows(pluginFeatureRows)}
                    </FeatureDomainPanel>

                    <FeatureDomainPanel
                        title="模型来源与渠道"
                        description="系统模型来源与用户自有渠道"
                        icon={<Sparkles className="size-4" aria-hidden="true" />}
                        status={<AdminStatusBadge label={draftFeatures.frontendModelsEnabled ? "前台模型目录" : "系统渠道"} tone="info" />}
                    >
                        <FeatureSourceRow saved={savedFeatures} draft={draftFeatures} saving={saving} onChange={requestFeatureChange} />
                        {renderFeatureRows(allFeatureRows.filter((row) => row.key === "customChannelsEnabled"))}
                    </FeatureDomainPanel>
                    <FeatureDomainPanel title="积分计费" description="积分中心与新任务计费规则" icon={<Coins className="size-4" aria-hidden="true" />} status={<AdminStatusBadge label="涉及计费" tone="warning" />}>
                        {renderFeatureRows(allFeatureRows.filter((row) => row.section === "billing"))}
                    </FeatureDomainPanel>
                </div>
            </div>
        </div>
    );
}

function FeatureDomainPanel({ className, title, description, icon, status, children }: { className?: string; title: string; description: string; icon: ReactNode; status: ReactNode; children: ReactNode }) {
    return (
        <section className={cn("admin-feature-domain", className)}>
            <header className="admin-feature-domain-header">
                <span className="admin-feature-domain-icon">{icon}</span>
                <div className="admin-feature-domain-copy min-w-0 flex-1">
                    <h2>{title}</h2>
                    <p>{description}</p>
                </div>
                <div className="admin-feature-domain-status">{status}</div>
            </header>
            <div className="admin-feature-domain-list">{children}</div>
        </section>
    );
}

function FeatureSettingRow({ row, saved, draft, saving, onChange }: { row: FeatureRow; saved: FeatureAvailability; draft: FeatureAvailability; saving: boolean; onChange: (key: FeatureKey, enabled: boolean) => void }) {
    const changed = saved[row.key] !== draft[row.key];
    const dependencyDisabled = Boolean(row.dependsOn && !draft[row.dependsOn]);
    const dependencyTitle = row.dependsOn ? featureByKey.get(row.dependsOn)?.title : undefined;
    const enabled = effectiveFeatureValue(draft, row.key);

    return (
        <article className={cn("admin-feature-board-row", changed && "is-dirty", !enabled && "is-off", row.dependsOn && "is-dependent")}>
            <div className="admin-feature-board-row-copy">
                <span className="admin-feature-board-row-name">
                    <strong>{row.title}</strong>
                    <span title={row.description}>{row.description}</span>
                    {dependencyTitle ? (
                        <span>
                            依赖：{dependencyTitle}
                            {dependencyDisabled ? "（未开启）" : ""}
                        </span>
                    ) : null}
                </span>
                {changed ? <span className="admin-feature-board-row-dirty">待保存</span> : null}
            </div>
            <div className="admin-feature-board-row-control">
                <span>{dependencyDisabled ? "依赖未开启" : enabled ? "已开放" : "已关闭"}</span>
                <Switch checked={draft[row.key]} disabled={saving || dependencyDisabled} onChange={(checked) => onChange(row.key, checked)} aria-label={`${draft[row.key] ? "关闭" : "开启"}${row.title}，需二次确认`} />
            </div>
        </article>
    );
}

function FeatureSourceRow({ saved, draft, saving, onChange }: { saved: FeatureAvailability; draft: FeatureAvailability; saving: boolean; onChange: (key: FeatureKey, enabled: boolean) => void }) {
    const changed = saved.frontendModelsEnabled !== draft.frontendModelsEnabled;
    return (
        <article className={cn("admin-feature-board-row is-source", changed && "is-dirty")}>
            <div className="admin-feature-board-row-copy">
                <span className="admin-feature-board-row-name">
                    <strong>用户模型目录</strong>
                    <span>{draft.frontendModelsEnabled ? "用户选模型时读取后台已配置并开放的前台模型目录。" : "用户选模型时，直接读取系统渠道中配置的模型。"}</span>
                </span>
                {changed ? <span className="admin-feature-board-row-dirty">待保存</span> : null}
            </div>
            <div className="admin-feature-board-source-selector" role="radiogroup" aria-label="选择用户模型目录来源">
                <button type="button" role="radio" aria-checked={!draft.frontendModelsEnabled} disabled={saving} className={cn(!draft.frontendModelsEnabled && "is-selected")} onClick={() => onChange("frontendModelsEnabled", false)}>
                    系统渠道
                </button>
                <button type="button" role="radio" aria-checked={draft.frontendModelsEnabled} disabled={saving} className={cn(draft.frontendModelsEnabled && "is-selected")} onClick={() => onChange("frontendModelsEnabled", true)}>
                    前台目录
                </button>
            </div>
        </article>
    );
}

function HomeHallModeRow({ draft, saving, onChange }: { draft: FeatureAvailability; saving: boolean; onChange: (mode: HomeHallMode) => void }) {
    const modes: Array<{ value: HomeHallMode; label: string }> = [
        { value: "inspirations", label: "灵感大厅" },
        { value: "discover", label: "发现广场" },
        { value: "both", label: "双标签" },
    ];
    return (
        <article className="admin-feature-board-row is-source">
            <div className="admin-feature-board-row-copy">
                <span className="admin-feature-board-row-name">
                    <strong>首页内容模式</strong>
                    <span>选择发现画布、灵感提示词或双标签展示；灵感大厅独立开关继续生效。</span>
                </span>
            </div>
            <div className="admin-feature-board-source-selector" role="radiogroup" aria-label="选择首页内容模式">
                {modes.map((mode) => (
                    <button key={mode.value} type="button" role="radio" aria-checked={draft.homeHallMode === mode.value} disabled={saving} className={cn(draft.homeHallMode === mode.value && "is-selected")} onClick={() => onChange(mode.value)}>
                        {mode.label}
                    </button>
                ))}
            </div>
        </article>
    );
}

function effectiveFeatureValue(features: FeatureAvailability, key: FeatureKey) {
    if (key === "systemPluginsVisibleToUsers") return features.pluginCenterEnabled && features.systemPluginsVisibleToUsers;
    if (key === "ecommerceVideoEnabled") return features.ecommerceEnabled && features.ecommerceVideoEnabled;
    return features[key];
}

function toEditablePayload(features: FeatureAvailability) {
    return {
        homeHallMode: features.homeHallMode,
        shortDramaEnabled: features.shortDramaEnabled,
        taskCenterEnabled: features.taskCenterEnabled,
        creditsEnabled: features.creditsEnabled,
        teamsEnabled: features.teamsEnabled,
        customChannelsEnabled: features.customChannelsEnabled,
        inspirationSourcesVisible: features.inspirationSourcesVisible,
        inspirationHallEnabled: features.inspirationHallEnabled,
        inspirationGalleryEnabled: features.inspirationGalleryEnabled,
        userFeedbackEnabled: features.userFeedbackEnabled,
        imageWorkbenchEnabled: features.imageWorkbenchEnabled,
        videoWorkbenchEnabled: features.videoWorkbenchEnabled,
        ecommerceEnabled: features.ecommerceEnabled,
        ecommerceVideoEnabled: features.ecommerceVideoEnabled,
        frontendModelsEnabled: features.frontendModelsEnabled,
        skillLibraryEnabled: features.skillLibraryEnabled,
        pluginCenterEnabled: features.pluginCenterEnabled,
        systemPluginsVisibleToUsers: features.systemPluginsVisibleToUsers,
    };
}

function sameEditableFeatures(left: FeatureAvailability, right: FeatureAvailability) {
    return editableFeatureKeys.every((key) => left[key] === right[key]) && left.homeHallMode === right.homeHallMode;
}

function parseFeatureAvailability(value: unknown): FeatureAvailability {
    if (!value || typeof value !== "object") throw new Error("功能开放配置响应格式无效");
    const record = value as Record<string, unknown>;
    for (const key of editableFeatureKeys) {
        if (typeof record[key] !== "boolean") throw new Error("功能开放配置响应缺少有效开关状态");
    }
    if (record.homeHallMode !== undefined && record.homeHallMode !== "inspirations" && record.homeHallMode !== "discover" && record.homeHallMode !== "both") throw new Error("首页内容模式无效");
    return {
        homeHallMode: (record.homeHallMode as HomeHallMode | undefined) ?? "inspirations",
        shortDramaEnabled: record.shortDramaEnabled as boolean,
        taskCenterEnabled: record.taskCenterEnabled as boolean,
        creditsEnabled: record.creditsEnabled as boolean,
        teamsEnabled: record.teamsEnabled as boolean,
        customChannelsEnabled: record.customChannelsEnabled as boolean,
        inspirationSourcesVisible: record.inspirationSourcesVisible as boolean,
        inspirationHallEnabled: record.inspirationHallEnabled as boolean,
        inspirationGalleryEnabled: record.inspirationGalleryEnabled as boolean,
        userFeedbackEnabled: record.userFeedbackEnabled as boolean,
        imageWorkbenchEnabled: record.imageWorkbenchEnabled as boolean,
        videoWorkbenchEnabled: record.videoWorkbenchEnabled as boolean,
        ecommerceEnabled: record.ecommerceEnabled as boolean,
        ecommerceVideoEnabled: record.ecommerceVideoEnabled as boolean,
        frontendModelsEnabled: record.frontendModelsEnabled as boolean,
        skillLibraryEnabled: record.skillLibraryEnabled as boolean,
        pluginCenterEnabled: record.pluginCenterEnabled as boolean,
        systemPluginsVisibleToUsers: record.systemPluginsVisibleToUsers as boolean,
        configured: typeof record.configured === "boolean" ? record.configured : undefined,
        updatedBy: typeof record.updatedBy === "string" ? record.updatedBy : undefined,
        updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : undefined,
    };
}
