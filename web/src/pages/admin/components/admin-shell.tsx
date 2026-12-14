import { ConfigProvider, Dropdown } from "antd";
import type { MenuProps } from "antd";
import {
    Activity,
    ArrowLeft,
    BarChart3,
    BellRing,
    BookOpenCheck,
    Bot,
    Crown,
    Palette,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    ClipboardCheck,
    CloudUpload,
    Coins,
    CreditCard,
    Database,
    FileClock,
    Gift,
    HardDrive,
    Home,
    Inbox,
    Infinity as InfinityIcon,
    KeyRound,
    Layers3,
    Headphones,
    LayoutGrid,
    LibraryBig,
    LogIn,
    MailSearch,
    Mail,
    Megaphone,
    MessageSquareText,
    Moon,
    MousePointerClick,
    Paintbrush,
    PersonStanding,
    PlugZap,
    RadioTower,
    RefreshCw,
    ReceiptText,
    Rows3,
    Settings2,
    Shapes,
    ShieldAlert,
    ShieldCheck,
    ShoppingBag,
    Sparkles,
    Sun,
    TicketCheck,
    ToggleLeft,
    UserCog,
    WandSparkles,
    UsersRound,
    Wand2,
} from "lucide-react";
import { createContext, Suspense, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { AppChangelogButton } from "@/components/layout/app-changelog-modal";
import { BrandLogoFrame } from "@/components/brand/brand-logo";
import { publishWorkspaceSidebarCollapsed, readWorkspaceSidebarCollapsed, subscribeWorkspaceSidebarCollapsed } from "@/components/layout/workspace-sidebar-state";
import { AppFeedbackProvider } from "@/components/layout/app-feedback";
import { cn } from "@/lib/utils";
import { ADMIN_PERMISSION_GROUPS, hasAdminPermission, type AdminAccess } from "@/lib/admin-permissions";
import { useThemeStore } from "@/stores/use-theme-store";
import { useGlobalAgentStore } from "@/stores/use-global-agent-store";
import { useUserStore } from "@/stores/use-user-store";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { readAdminNavigationGroupState, writeAdminNavigationGroupState, type AdminNavigationGroupId } from "../lib/admin-navigation-state";
import { getIsolatedAdminAntTheme } from "../theme/admin-ant-theme";
import { AdminTooltip } from "../ui/controls";
import { AdminGlobalSearch } from "./admin-global-search";
import type { AdminSearchEntry } from "../lib/navigation-search";
import { AdminDensityProvider, useAdminDensity } from "./admin-density";
import "@/styles/admin-ui.css";
import "../theme/admin-tokens.css";
import "../theme/admin-chrome.css";

type AdminNavigationItem = {
    path: string;
    label: string;
    description?: string;
    /** 折叠侧栏图标下方的两字名称，与用户端折叠导航保持一致。 */
    shortLabel: string;
    keywords?: string;
    icon: ReactNode;
    requireFeature?: "frontendModelsEnabled";
    fullAdminOnly?: boolean;
};

type AdminNavigationGroupBase = {
    label: string;
    items: AdminNavigationItem[];
};

type AdminNavigationGroup = AdminNavigationGroupBase & { id: AdminNavigationGroupId; collapsible: true };

// 一个页面一个入口，按管理员的工作对象分组：先看运行状况，再处理用户与钱，再管模型供给，最后是低频的平台配置。
const AdminSearchEntriesContext = createContext<readonly AdminSearchEntry[]>([]);

const adminNavigation: AdminNavigationGroup[] = [
    {
        id: "analytics",
        label: "经营分析",
        collapsible: true,
        items: [
            { path: "/admin", label: "数据概览", shortLabel: "数据", description: "活跃、调用与成本趋势", icon: <BarChart3 className="size-4" /> },
            { path: "/admin/control-preview", label: "控制预览", shortLabel: "控制", description: "积分流向、消费排行与模型使用", icon: <Activity className="size-4" /> },
            { path: "/admin/logs", label: "请求明细", shortLabel: "请求", description: "上游调用与费用", icon: <FileClock className="size-4" /> },
            { path: "/admin/traffic", label: "访问统计", shortLabel: "访问", icon: <MousePointerClick className="size-4" /> },
            { path: "/admin/email-logs", label: "邮件记录", shortLabel: "邮件", icon: <MailSearch className="size-4" /> },
        ],
    },
    {
        id: "platform",
        label: "平台资源",
        collapsible: true,
        items: [
            { path: "/admin/channels", label: "系统渠道", shortLabel: "系统", description: "渠道、模型与售价", icon: <RadioTower className="size-4" /> },
            { path: "/admin/models", label: "前台模型", shortLabel: "前台", description: "展示、线路与用户价格", icon: <Layers3 className="size-4" />, requireFeature: "frontendModelsEnabled" },
            { path: "/admin/plugins", label: "插件管理", shortLabel: "插件", description: "平台可用性、上传与卸载", icon: <PlugZap className="size-4" /> },
            { path: "/admin/skills", label: "技能管理", shortLabel: "技能", description: "技能上架、文件编辑与管理", icon: <BookOpenCheck className="size-4" /> },
            { path: "/admin/skill-curation", label: "技能分类", shortLabel: "技能", description: "平台策展与分类维护", icon: <BookOpenCheck className="size-4" /> },
            { path: "/admin/prompt-templates", label: "提示词模板", shortLabel: "提示", description: "平台创作策略版本", icon: <MessageSquareText className="size-4" /> },
            { path: "/admin/workbench-tools", label: "工作台工具", shortLabel: "工作", description: "生图/视频工具与预设", icon: <WandSparkles className="size-4" /> },
            { path: "/admin/request-protocols", label: "请求协议", shortLabel: "协议", icon: <PlugZap className="size-4" /> },
            { path: "/admin/mcp", label: "MCP 配置", shortLabel: "MCP", icon: <PlugZap className="size-4" /> },
        ],
    },
    {
        id: "users",
        label: "用户与服务",
        collapsible: true,
        items: [
            { path: "/admin/users", label: "用户管理", shortLabel: "用户", description: "普通用户账号与状态", icon: <UsersRound className="size-4" /> },
            { path: "/admin/user-groups", label: "用户分组", shortLabel: "分组", description: "用户分组与可用渠道", icon: <Crown className="size-4" /> },
            { path: "/admin/administrators", label: "管理员配置", shortLabel: "管理", description: "管理员账号与模块权限", icon: <UserCog className="size-4" />, fullAdminOnly: true },
            { path: "/admin/customer-service", label: "客服配置", shortLabel: "客服", description: "客服入口、样式与移动", icon: <Headphones className="size-4" /> },
            { path: "/admin/login-logs", label: "用户登录日志", shortLabel: "用户", description: "登录、失败与主动退出", icon: <FileClock className="size-4" /> },
            { path: "/admin/feedbacks", label: "用户反馈", shortLabel: "用户", description: "Bug、功能提议与收件箱答复", icon: <Inbox className="size-4" /> },
            { path: "/admin/agent-lessons", label: "Agent 记忆", shortLabel: "Ag", description: "按用户查看个人记忆", icon: <Sparkles className="size-4" /> },
        ],
    },
    {
        id: "ecommerce",
        label: "电商 Agent",
        collapsible: true,
        items: [
            { path: "/admin/ecommerce/agent", label: "电商 Agent 配置", shortLabel: "配置", description: "开放状态、阶段模型与创作助手", icon: <Bot className="size-4" /> },
            { path: "/admin/ecommerce/library", label: "知识与技能", shortLabel: "知识", description: "电商知识库、技能与品类", icon: <BookOpenCheck className="size-4" /> },
        ],
    },
    {
        id: "commerce",
        label: "商品运营",
        collapsible: true,
        items: [
            { path: "/admin/product-operations", label: "商品管理", shortLabel: "商品", description: "充值套餐与销售配置", icon: <ShoppingBag className="size-4" /> },
            { path: "/admin/redemption-codes", label: "兑换码", shortLabel: "兑换", description: "生成与查看兑换码批次", icon: <TicketCheck className="size-4" /> },
        ],
    },
    {
        id: "finance",
        label: "财务管理",
        collapsible: true,
        items: [
            { path: "/admin/payments", label: "支付渠道", shortLabel: "支付", description: "支付渠道配置", icon: <CreditCard className="size-4" /> },
            { path: "/admin/payment-orders", label: "支付订单", shortLabel: "支付", description: "订单查询与状态同步", icon: <ReceiptText className="size-4" /> },
            { path: "/admin/payment-reconciliation", label: "支付对账", shortLabel: "支付", description: "账单执行与异常核对", icon: <ClipboardCheck className="size-4" /> },
            { path: "/admin/credit-operations", label: "积分运营", shortLabel: "积分", description: "人工调账与异常计费", icon: <Coins className="size-4" /> },
            { path: "/admin/referrals", label: "邀请返利", shortLabel: "邀请", description: "邀请统计、推广规则与逐笔审核", icon: <KeyRound className="size-4" /> },
        ],
    },
    {
        id: "content",
        label: "内容与通知",
        collapsible: true,
        items: [
            { path: "/admin/pose-library", label: "姿势库", shortLabel: "姿势", description: "导入、同步与维护姿势参考图", icon: <PersonStanding className="size-4" /> },
            { path: "/admin/announcements", label: "系统公告", shortLabel: "系统", description: "发布、关闭与历史公告", icon: <BellRing className="size-4" /> },
            { path: "/admin/banner-announcements", label: "常驻通知", shortLabel: "常驻", description: "首页顶部常驻滚动通知", icon: <Megaphone className="size-4" /> },
        ],
    },
    {
        id: "settings",
        label: "系统配置",
        collapsible: true,
        items: [
            { path: "/admin/settings/appearance", label: "站点及外观", shortLabel: "站点", description: "品牌、Canvas/Live2D、更新公告、SEO 与备案", icon: <Palette className="size-4" /> },
            { path: "/admin/settings/features", label: "功能开放", shortLabel: "功能", description: "工作台、插件与模型能力", icon: <ToggleLeft className="size-4" /> },
            { path: "/admin/settings/drawing-engine", label: "绘图工具", shortLabel: "绘图", description: "画布绘图节点默认引擎", icon: <Paintbrush className="size-4" /> },
            { path: "/admin/settings/system-performance", label: "系统性能", shortLabel: "系统", description: "主机、数据库与缓存状态", icon: <Activity className="size-4" /> },
            { path: "/admin/settings/access", label: "登录与注册", shortLabel: "登录", description: "账号创建与第三方登录", icon: <ShieldCheck className="size-4" /> },
            { path: "/admin/settings/email", label: "邮件服务", shortLabel: "邮件", description: "注册验证码与 SMTP", icon: <Mail className="size-4" /> },
            { path: "/admin/settings/sms", label: "短信与验证码", shortLabel: "短信", description: "短信渠道、认证方式和发送记录", icon: <MessageSquareText className="size-4" /> },
            { path: "/admin/settings/database-backup", label: "数据库备份", shortLabel: "备份", description: "加密备份与任务记录", icon: <Database className="size-4" />, fullAdminOnly: true },
            { path: "/admin/settings/ark-private-assets", label: "方舟素材库", shortLabel: "方舟", description: "Seedance 可信参考素材", icon: <CloudUpload className="size-4" /> },
            { path: "/admin/settings/response-interception", label: "模型响应拦截", shortLabel: "模型", description: "先启用策略，再配置替换规则", icon: <ShieldAlert className="size-4" /> },
            { path: "/admin/settings/third-party", label: "第三方参数配置", shortLabel: "第三", description: "先配置凭据，再开放用户入口", icon: <KeyRound className="size-4" /> },
            { path: "/admin/settings/system-update", label: "系统更新", shortLabel: "系统", description: "检查版本、备份与安全更新", icon: <RefreshCw className="size-4" /> },
        ],
    },
    {
        id: "storage",
        label: "存储与备份",
        collapsible: true,
        items: [
            { path: "/admin/resources", label: "存储资源", shortLabel: "存储", description: "资源列表、容量与预览", icon: <Database className="size-4" /> },
            { path: "/admin/settings/runtime-policy", label: "资源与策略", shortLabel: "资源", description: "配额、并发、频控与超时", icon: <Settings2 className="size-4" /> },
            { path: "/admin/settings/storage", label: "存储服务", shortLabel: "存储", description: "对象存储与资源存储", icon: <HardDrive className="size-4" /> },
            { path: "/admin/discover-canvases", label: "发现画布管理", shortLabel: "发现", keywords: "发现 广场 画布 模板 复刻", icon: <LayoutGrid className="size-4" /> },
            { path: "/admin/official-assets", label: "官方素材库", shortLabel: "素材", icon: <LibraryBig className="size-4" /> },
            { path: "/admin/official-asset-recommendations", label: "素材推荐审核", shortLabel: "审核", icon: <Inbox className="size-4" /> },
        ],
    },
];

const permissionByAdminPath = new Map<string, (typeof ADMIN_PERMISSION_GROUPS)[number]["items"][number]["permission"]>();
for (const group of ADMIN_PERMISSION_GROUPS) {
    for (const item of group.items) {
        if (item.path) permissionByAdminPath.set(item.path, item.permission);
    }
}
permissionByAdminPath.set("/admin/login-logs", "admin.users.accounts");
permissionByAdminPath.set("/admin/skill-curation", "admin.platform.skills");
permissionByAdminPath.set("/admin/email-logs", "admin.settings.email");
permissionByAdminPath.set("/admin/official-asset-recommendations", "admin.content.official_assets");
permissionByAdminPath.set("/admin/referral", "admin.finance.referrals");

function canAccessAdminItem(item: AdminNavigationItem, access: AdminAccess | undefined) {
    if (item.fullAdminOnly) return access?.level === "full";
    const permission = permissionByAdminPath.get(item.path);
    return Boolean(permission && hasAdminPermission(access, permission));
}

function isAdminNavigationPath(pathname: string, navigationPath: string) {
    if (navigationPath === "/admin") {
        return pathname === navigationPath;
    }
    return pathname === navigationPath || pathname.startsWith(`${navigationPath}/`);
}

function findAdminNavigation(pathname: string) {
    for (const group of adminNavigation) {
        const item = group.items.find((candidate) => isAdminNavigationPath(pathname, candidate.path));
        if (item) return { group, item };
    }
    return undefined;
}

function visibleNavigationGroups(features: Partial<Record<"frontendModelsEnabled", boolean>>) {
    return adminNavigation.map((group) => ({ ...group, items: group.items.filter((item) => !item.requireFeature || features[item.requireFeature]) })).filter((group) => group.items.length > 0);
}

// v2：从“全部展开”改为默认只展开当前所在分组，菜单更紧凑。
const expandedGroupsStorageKey = "admin-nav-expanded-groups-v2";

function readExpandedGroups(currentGroupKey?: string): Set<string> {
    const fallback = new Set(currentGroupKey ? [currentGroupKey] : []);
    if (typeof window === "undefined") return fallback;
    try {
        const saved = JSON.parse(window.localStorage.getItem(expandedGroupsStorageKey) || "null") as string[] | null;
        return Array.isArray(saved) ? new Set(saved) : fallback;
    } catch {
        return fallback;
    }
}

function adminPopupContainer(node?: HTMLElement) {
    return document.getElementById("admin-root") || node?.closest("[data-admin-root]") || document.body;
}

export function AdminShell() {
    const userId = useUserStore((state) => state.user?.id);
    return (
        <AdminDensityProvider key={userId || "anonymous"} userId={userId}>
            <AdminShellLayout />
        </AdminDensityProvider>
    );
}

function AdminShellLayout() {
    const { density } = useAdminDensity();
    const features = useUserStore((state) => state.features);
    const adminAccess = useUserStore((state) => state.user?.adminAccess);
    const searchEntries = visibleNavigationGroups(features).flatMap((group) => group.items.filter((item) => canAccessAdminItem(item, adminAccess)).map((item) => ({ path: item.path, label: item.label, group: group.label, keywords: item.keywords })));
    const appearance = useAppearanceStore((state) => state.appearance);
    const [collapsed, setCollapsed] = useState(readWorkspaceSidebarCollapsed);
    const dark = useThemeStore((state) => state.theme === "dark");

    // 进入后台后空闲预取其他页面代码，切换菜单时不再出现加载白屏。

    useEffect(() => {
        document.body.classList.add("admin-overlays");
        return () => document.body.classList.remove("admin-overlays");
    }, []);

    useEffect(() => {
        return subscribeWorkspaceSidebarCollapsed(setCollapsed);
    }, []);

    const toggleCollapsed = () => {
        const next = !collapsed;
        setCollapsed(next);
        publishWorkspaceSidebarCollapsed(next);
    };

    return (
        <ConfigProvider theme={getIsolatedAdminAntTheme(dark)} getPopupContainer={(node) => adminPopupContainer(node)}>
            <AppFeedbackProvider>
                <main id="admin-root" data-admin-root data-admin-density={density} className="admin-shell flex h-full min-h-0 overflow-hidden">
                    <aside className={cn("admin-sidebar hidden shrink-0 flex-col overflow-hidden lg:flex", collapsed && "is-collapsed")}>
                        <div className="admin-sidebar-identity shrink-0">
                            <AdminTooltip title={collapsed ? (appearance.updates?.enabled ? "查看更新公告" : "查看更新日志") : undefined} placement="right">
                                <AppChangelogButton
                                    className={cn("admin-sidebar-brand-button", collapsed && "is-collapsed")}
                                    icon={<BrandLogoFrame className="admin-sidebar-brand-mark grid shrink-0 place-items-center bg-foreground text-background" logoClassName="size-5 object-contain" alt="" fallback={<InfinityIcon className="size-4" />} />}
                                    label={appearance.brandName}
                                    showLabel={!collapsed}
                                    showVersion={!collapsed}
                                    labelClassName="admin-sidebar-brand-title"
                                    versionClassName="admin-sidebar-brand-version"
                                />
                            </AdminTooltip>
                        </div>
                        <AdminNavigation collapsed={collapsed} />
                        <div className={cn("admin-sidebar-footer shrink-0", collapsed && "is-collapsed")}>
                            <div className="admin-sidebar-footer-row">
                                <AdminTooltip title={collapsed ? "返回创作台" : undefined} placement="right">
                                    <NavLink to="/" aria-label={collapsed ? "返回创作台" : undefined} className={cn("admin-nav-link", collapsed && "is-collapsed")}>
                                        <Home className="size-4" strokeWidth={1.6} />
                                        {collapsed ? <span className="admin-nav-short-label">返回</span> : <span>返回创作台</span>}
                                    </NavLink>
                                </AdminTooltip>
                            </div>
                        </div>
                    </aside>
                    <AdminTooltip title={collapsed ? "展开侧栏" : "收起侧栏"} placement="right">
                        <button type="button" className={cn("admin-sidebar-edge-toggle hidden lg:grid", collapsed && "is-collapsed")} onClick={toggleCollapsed} aria-label={collapsed ? "展开侧栏" : "收起侧栏"} aria-expanded={!collapsed}>
                            {collapsed ? <ChevronRight className="size-3.5" aria-hidden="true" /> : <ChevronLeft className="size-3.5" aria-hidden="true" />}
                        </button>
                    </AdminTooltip>
                    <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
                        <MobileAdminNavigation />
                        <AdminSearchEntriesContext.Provider value={searchEntries}>
                            <Suspense
                                fallback={
                                    <div className="p-8 text-sm" role="status">
                                        正在加载管理页面…
                                    </div>
                                }
                            >
                                <Outlet />
                            </Suspense>
                        </AdminSearchEntriesContext.Provider>
                    </section>
                </main>
            </AppFeedbackProvider>
        </ConfigProvider>
    );
}

export function AdminPageFrame({
    title,
    titleSuffix,
    description,
    actions,
    back,
    scroll = false,
    className,
    children,
}: {
    title: string;
    titleSuffix?: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    back?: { label: string; onClick: () => void };
    scroll?: boolean;
    className?: string;
    children: ReactNode;
}) {
    const location = useLocation();
    const current = findAdminNavigation(location.pathname);
    const searchEntries = useContext(AdminSearchEntriesContext);

    return (
        <div className={cn("admin-page-root", scroll && "admin-page-root-scrollable", className)}>
            <div className={cn("admin-page-frame", scroll && "admin-page-frame-scrollable")}>
                <header className="admin-page-header flex shrink-0 flex-col lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-center gap-2">
                        {back ? (
                            <AdminTooltip title={back.label}>
                                <button type="button" className="admin-icon-button shrink-0" aria-label={back.label} onClick={back.onClick}>
                                    <ArrowLeft className="size-4" />
                                </button>
                            </AdminTooltip>
                        ) : null}
                        <div className="admin-page-title-block min-w-0">
                            <nav className="admin-page-location" aria-label="当前位置">
                                <span className="admin-page-location-section">{current?.group.label ?? "管理后台"}</span>
                                <span className="admin-page-location-separator" aria-hidden="true">
                                    /
                                </span>
                                {back && current ? (
                                    <>
                                        <Link to={current.item.path} className="admin-page-location-section is-link">
                                            {current.item.label}
                                        </Link>
                                        <span className="admin-page-location-separator" aria-hidden="true">
                                            /
                                        </span>
                                    </>
                                ) : null}
                                <h1 className="admin-page-title truncate">{title}</h1>
                                {titleSuffix}
                            </nav>
                            {description ? <p className="admin-page-description">{description}</p> : null}
                        </div>
                    </div>
                    <div className="admin-page-actions flex shrink-0 flex-wrap items-center">
                        {actions}
                        <AdminDensityButton />
                        <AdminThemeButton />
                        {searchEntries.length ? <AdminGlobalSearch entries={searchEntries} /> : null}
                    </div>
                </header>
                {children}
            </div>
        </div>
    );
}

function AdminDensityButton() {
    const { density, toggleDensity } = useAdminDensity();
    return (
        <AdminTooltip title={density === "compact" ? "切换为舒适行距" : "切换为紧凑行距"}>
            <button type="button" className="admin-density-toggle" onClick={toggleDensity} aria-label="紧凑表格行距" aria-pressed={density === "compact"}>
                <Rows3 className="size-4" aria-hidden="true" />
                <span className="admin-density-label">{density === "compact" ? "紧凑" : "舒适"}</span>
            </button>
        </AdminTooltip>
    );
}

function AdminThemeButton() {
    const theme = useThemeStore((state) => state.theme);
    const setTheme = useThemeStore((state) => state.setTheme);
    const dark = theme === "dark";

    return (
        <AdminTooltip title={dark ? "切换到浅色主题" : "切换到深色主题"} placement="bottom">
            <button type="button" className="admin-page-theme-toggle shrink-0" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? "切换到浅色主题" : "切换到深色主题"}>
                {dark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
            </button>
        </AdminTooltip>
    );
}

function MobileAdminNavigation() {
    const features = useUserStore((state) => state.features);
    const adminAccess = useUserStore((state) => state.user?.adminAccess);
    const location = useLocation();
    const visibleGroups = adminNavigation.map((group) => ({ ...group, items: group.items.filter((item) => canAccessAdminItem(item, adminAccess) && (!item.requireFeature || features[item.requireFeature])) })).filter((group) => group.items.length > 0);
    const visibleItems = visibleGroups.flatMap((group) => group.items);
    const currentItem = visibleItems.find((item) => item.path === location.pathname) || visibleItems[0];
    const menuItems: MenuProps["items"] = visibleGroups.map((group) => ({
        type: "group",
        key: `group-${group.id}`,
        label: group.label,
        children: group.items.map((item) => ({
            key: item.path,
            label: (
                <Link to={item.path} className="admin-mobile-navigation-menu-link">
                    {item.icon}
                    <span>{item.label}</span>
                </Link>
            ),
        })),
    }));

    return (
        <nav className="admin-mobile-navigation flex shrink-0 items-center justify-between gap-2 lg:hidden" aria-label="管理后台导航">
            <Dropdown menu={{ items: menuItems, selectable: true, selectedKeys: currentItem ? [currentItem.path] : [], className: "admin-mobile-navigation-menu" }} trigger={["click"]} placement="bottomLeft">
                <button type="button" className="admin-mobile-navigation-trigger" aria-label={`打开管理后台导航，当前页面${currentItem?.label || "未知"}`}>
                    <span className="admin-mobile-navigation-current-icon">{currentItem?.icon}</span>
                    <span className="min-w-0 text-left">
                        <span className="admin-mobile-navigation-eyebrow">管理后台</span>
                        <span className="admin-mobile-navigation-current-label">{currentItem?.label || "选择页面"}</span>
                    </span>
                    <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                </button>
            </Dropdown>
            <div className="flex shrink-0 items-center gap-1">
                <button type="button" className="admin-mobile-navigation-action admin-mobile-agent-entry" aria-label="打开 Agent 助手" title="打开 Agent 助手" onClick={() => useGlobalAgentStore.getState().openAgent()}>
                    <Bot className="size-4" />
                </button>
                <AdminTooltip title="返回创作台">
                    <Link to="/" className="admin-mobile-navigation-action" aria-label="返回创作台">
                        <Home className="size-4" aria-hidden="true" />
                    </Link>
                </AdminTooltip>
                <AppChangelogButton className="admin-mobile-navigation-action [&_svg]:size-4" />
            </div>
        </nav>
    );
}

function AdminNavigation({ collapsed }: { collapsed: boolean }) {
    const features = useUserStore((state) => state.features);
    const adminAccess = useUserStore((state) => state.user?.adminAccess);
    const location = useLocation();
    const [openGroups, setOpenGroups] = useState(readAdminNavigationGroupState);

    useEffect(() => {
        const activeGroup = adminNavigation.find((group) => group.collapsible && group.items.some((item) => isAdminNavigationPath(location.pathname, item.path)));
        if (!activeGroup || !activeGroup.collapsible) return;

        setOpenGroups((current) => (current[activeGroup.id] ? current : { ...current, [activeGroup.id]: true }));
    }, [location.pathname]);

    useEffect(() => {
        writeAdminNavigationGroupState(openGroups);
    }, [openGroups]);

    const toggleGroup = (groupId: AdminNavigationGroupId) => {
        setOpenGroups((current) => ({ ...current, [groupId]: !current[groupId] }));
    };

    return (
        <nav className="admin-sidebar-nav flex-1 overflow-y-auto" aria-label="管理后台菜单">
            {adminNavigation.map((group, groupIndex) => {
                const visibleItems = group.items.filter((item) => canAccessAdminItem(item, adminAccess) && (!item.requireFeature || features[item.requireFeature]));
                if (visibleItems.length === 0) return null;

                const links = visibleItems.map((item) => (
                    <AdminTooltip key={item.path} delay={100} title={collapsed ? item.label : undefined} placement="right">
                        <NavLink to={item.path} end={item.path === "/admin"} aria-label={collapsed ? item.label : undefined} className={({ isActive }) => cn("admin-nav-link", collapsed && "is-collapsed", isActive && "is-active")}>
                            {item.icon}
                            {collapsed ? <span className="admin-nav-short-label">{item.shortLabel}</span> : <span className="truncate">{item.label}</span>}
                        </NavLink>
                    </AdminTooltip>
                ));

                if (collapsed) {
                    return (
                        <div key={group.id} className="admin-nav-group">
                            {groupIndex > 0 ? <div className="admin-nav-collapsed-separator" /> : null}
                            <div className="admin-nav-group-items is-collapsed">{links}</div>
                        </div>
                    );
                }

                const isOpen = openGroups[group.id];
                const contentId = `admin-nav-group-${group.id}`;
                return (
                    <div key={group.id} className="admin-nav-group">
                        <button type="button" className="admin-nav-group-toggle" aria-expanded={isOpen} aria-controls={contentId} onClick={() => toggleGroup(group.id)}>
                            <span className="admin-nav-group-label">{group.label}</span>
                            <ChevronRight className={cn("admin-nav-group-chevron", isOpen && "is-open")} aria-hidden="true" />
                        </button>
                        <div id={contentId} className={cn("admin-nav-group-content", !isOpen && "is-folded")} aria-hidden={!isOpen} inert={!isOpen}>
                            <div className="admin-nav-group-items">{links}</div>
                        </div>
                    </div>
                );
            })}
        </nav>
    );
}
