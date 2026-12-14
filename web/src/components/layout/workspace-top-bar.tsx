import { ChevronRight, Coins, Ellipsis, PanelLeftClose, PanelLeftOpen, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, type Ref } from "react";
import { Link, useLocation } from "react-router";
import { useTranslation } from "react-i18next";

import { TopbarFeedbackButton } from "@/components/feedback/topbar-feedback-button";
import { SystemAnnouncementCenter } from "@/components/layout/system-announcement-center";
import { WorkspaceAccountMenu } from "@/components/layout/workspace-account-menu";
import { WorkspaceCreditPopover } from "@/components/layout/workspace-credit-popover";
import { WorkspaceTopBarExtensionSlot } from "@/components/layout/workspace-top-bar-extension";
import { WorkspaceTopBarCheckin } from "@/components/layout/workspace-top-bar-checkin";
import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { LanguageMenu } from "@/components/layout/language-menu";
import { useThemeStore } from "@/stores/use-theme-store";
import { useUserStore } from "@/stores/use-user-store";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { useWalletBalance } from "@/hooks/use-wallet-balance";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSpaceCreditOverview } from "@/hooks/use-space-credit-overview";
import { openWorkspaceWallet } from "@/lib/workspace-wallet";
import { workspacePageTitleKey } from "@/lib/workspace-page-title";
import { teamCredits, teamIdFromPath } from "@/lib/team-query-keys";
import { TeamInvitationTrigger } from "./team-invitation-center";
import { TeamSpacePopover } from "./team-space-directory";

export function WorkspaceTopBar({ sidebarOpen, onToggleSidebar, sidebarTriggerRef }: { sidebarOpen: boolean; onToggleSidebar: () => void; sidebarTriggerRef?: Ref<HTMLButtonElement> }) {
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    const { t } = useTranslation();
    const theme = useThemeStore((state) => state.theme);
    const setTheme = useThemeStore((state) => state.setTheme);
    const user = useUserStore((state) => state.user);
    const creditsEnabled = useUserStore((state) => state.features.creditsEnabled);
    const teamsEnabled = useUserStore((state) => state.features.teamsEnabled);
    const BalanceMark = Coins;
    const { pathname } = useLocation();
    const teamId = teamIdFromPath(pathname);
    const { availableMicrocredits } = useWalletBalance(user?.id, creditsEnabled && !teamsEnabled);
    const overview = useSpaceCreditOverview();
    const data = overview.isError ? undefined : overview.data;
    const scopedCredit = data?.spaces.find((space) => space.teamId === teamId);
    const spaceCredit = teamId ? scopedCredit : data?.personal;
    const balanceMicrocredits = teamsEnabled ? spaceCredit?.availableMicrocredits : availableMicrocredits;
    const spaceBalance = balanceMicrocredits == null ? "—" : teamCredits(balanceMicrocredits, 2);
    const spaceTitle = t(teamId ? "account.wallet.spaceCredits" : "account.wallet.personalCredits");
    const teamTotal =
        !teamId && data?.spaces.length
            ? t("account.wallet.teamTotal", {
                  balance: teamCredits(
                      data.spaces.reduce((sum, space) => sum + space.availableMicrocredits, 0),
                      2,
                  ),
              })
            : "";
    const spaceLabel = t("account.wallet.spaceOverview", { summary: [spaceTitle, spaceBalance, teamTotal].filter(Boolean).join(" ") });
    const sectionKey = workspacePageTitleKey(pathname);
    const pageTitle = teamId ? scopedCredit?.name || "团队空间" : pathname === "/teams" ? "公司与团队" : sectionKey ? t(sectionKey) : brandName;
    const compact = useMediaQuery("(max-width: 640px)");
    const [utilitiesOpen, setUtilitiesOpen] = useState(false);
    const utilityRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        setUtilitiesOpen(false);
    }, [pathname, compact]);
    useEffect(() => {
        if (!utilitiesOpen) return;
        const closeOutside = (event: PointerEvent) => {
            if (!utilityRef.current?.contains(event.target as Node)) setUtilitiesOpen(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            setUtilitiesOpen(false);
            utilityRef.current?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus();
        };
        document.addEventListener("pointerdown", closeOutside);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("pointerdown", closeOutside);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [utilitiesOpen]);
    const utilities = (
        <div id="workspace-topbar-utilities" hidden={compact && !utilitiesOpen} className={compact ? "workspace-mobile-utilities" : "app-workspace-topbar-utilities"}>
            <LanguageMenu />
            {user ? <TopbarFeedbackButton /> : null}
            {user && teamsEnabled ? <TeamInvitationTrigger userId={user.id} /> : null}
            {user ? <SystemAnnouncementCenter userId={user.id} className="app-workspace-topbar-icon-button" autoOpen /> : null}
            <AnimatedThemeToggler className="app-workspace-topbar-icon-button" theme={theme} onThemeChange={setTheme} aria-label={t("shell.toggleTheme")} />
        </div>
    );

    return (
        <header className="app-workspace-topbar">
            <button
                ref={sidebarTriggerRef}
                type="button"
                className="app-workspace-mobile-menu app-workspace-topbar-icon-button"
                aria-expanded={sidebarOpen}
                aria-label={sidebarOpen ? t("shell.collapseSidebar") : t("shell.expandSidebar")}
                onClick={onToggleSidebar}
            >
                {sidebarOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
            </button>
            <nav className="app-workspace-topbar-breadcrumb" aria-label={t("shell.breadcrumb")}>
                <Link to="/?home=1" className="font-medium text-foreground/65 transition-colors hover:text-foreground">
                    {brandName}
                </Link>
                <ChevronRight aria-hidden />
                <span className="truncate" aria-current="page">
                    {pageTitle}
                </span>
            </nav>
            <WorkspaceTopBarExtensionSlot />
            <div className="app-workspace-topbar-actions">
                {creditsEnabled && user && (
                    <div className="app-workspace-topbar-wallet">
                        {teamsEnabled && teamId ? (
                            <TeamSpacePopover placement="bottomRight">
                                <button type="button" className="app-workspace-topbar-credit-pill space-credit-pill" aria-haspopup="dialog" aria-label={spaceLabel} title={spaceLabel}>
                                    <BalanceMark aria-hidden />
                                    <span>{spaceTitle}</span>
                                    <strong>{spaceBalance}</strong>
                                    {teamTotal && <small>{teamTotal}</small>}
                                </button>
                            </TeamSpacePopover>
                        ) : (
                            <WorkspaceCreditPopover key={user.id} userId={user.id} trigger="click">
                                <button type="button" className={`app-workspace-topbar-credit-pill${teamsEnabled ? " space-credit-pill" : ""}`} aria-label={`查看积分与兑换码，当前余额 ${spaceBalance}`} aria-haspopup="dialog">
                                    <BalanceMark aria-hidden />
                                    <span>{teamsEnabled ? spaceTitle : t("shell.credits")}</span>
                                    <strong>{spaceBalance}</strong>
                                    {teamTotal && <small>{teamTotal}</small>}
                                </button>
                            </WorkspaceCreditPopover>
                        )}
                        {teamsEnabled && teamId ? (
                            <Link className="app-workspace-topbar-topup" to={`/teams/${encodeURIComponent(teamId)}/wallet`}>
                                {t("account.wallet.viewAllocation")}
                            </Link>
                        ) : (
                            <button type="button" className="app-workspace-topbar-topup" onClick={() => openWorkspaceWallet({ tab: "topup", category: "credits" })}>
                                {t("account.wallet.tabTopup")}
                            </button>
                        )}
                    </div>
                )}
                <div className="workspace-topbar-secondary-actions">
                    <div ref={utilityRef} className="workspace-topbar-utility-container">
                        {compact ? (
                            <button
                                type="button"
                                className="app-workspace-topbar-icon-button"
                                aria-label={t("shell.account.actions")}
                                aria-expanded={utilitiesOpen}
                                aria-controls="workspace-topbar-utilities"
                                onClick={() => setUtilitiesOpen((open) => !open)}
                            >
                                <Ellipsis aria-hidden />
                            </button>
                        ) : null}
                        {utilities}
                    </div>
                    <WorkspaceAccountMenu showSpaceCredits={compact && creditsEnabled && teamsEnabled} />
                </div>
            </div>
            {pathname === "/" || pathname === "/create" ? <WorkspaceTopBarCheckin /> : null}
        </header>
    );
}
