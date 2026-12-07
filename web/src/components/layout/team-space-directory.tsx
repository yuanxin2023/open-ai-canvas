import { cloneElement, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactElement } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Input, Popover, type InputRef } from "antd";
import { ArrowUpRight, Building2, Check, Layers2, Plus, Search, UserRound, UsersRound, Wallet, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import { usePopoverAnchorAlign } from "@/hooks/use-popover-anchor-align";
import { useSpaceCreditOverview } from "@/hooks/use-space-credit-overview";
import { teamCredits, teamIdFromPath, teamKeys } from "@/lib/team-query-keys";
import { openWorkspaceWallet } from "@/lib/workspace-wallet";
import { listTeams, type SpaceCreditOverview, type TeamSpaceCredit } from "@/services/api/teams";
import { useUserStore } from "@/stores/use-user-store";
import "./team-spaces.css";

type SpaceRow = { id: string; name: string; parentId?: string; parentName?: string; role?: TeamSpaceCredit["role"]; availableMicrocredits?: number; poolAvailableMicrocredits?: number };

function creditRows(overview: SpaceCreditOverview): SpaceRow[] {
    return overview.spaces.map((space) => ({ ...space, id: space.teamId }));
}

function SpaceRows({ spaces, personalBalance, filter = "", activeId, compactLabels = false, onChoose }: { spaces: SpaceRow[]; personalBalance?: number; filter?: string; activeId?: string; compactLabels?: boolean; onChoose: (id: string) => void }) {
    const needle = filter.trim().toLocaleLowerCase();
    const children = new Map<string, SpaceRow[]>();
    for (const space of spaces) {
        if (!space.parentId) continue;
        const group = children.get(space.parentId) || [];
        group.push(space);
        children.set(space.parentId, group);
    }
    const rows: SpaceRow[] = [{ id: "", name: "个人空间", availableMicrocredits: personalBalance }, ...spaces.filter((space) => !space.parentId).flatMap((root) => [root, ...(children.get(root.id) || [])])];
    const visible = rows.filter((space) => `${space.parentName || ""} ${space.name}`.toLocaleLowerCase().includes(needle));
    if (!visible.length)
        return (
            <p className="space-directory-empty" role="status">
                没有匹配的空间，试试公司或小组名称。
            </p>
        );
    return (
        <ul className="space-directory-rows" aria-label="空间列表">
            {visible.map((space) => {
                const Icon = !space.id ? UserRound : space.parentId ? UsersRound : Building2;
                const current = activeId === space.id;
                return (
                    <li key={space.id}>
                        <button type="button" className="space-directory-row" data-group={Boolean(space.parentId) || undefined} aria-current={current ? "location" : undefined} onClick={() => onChoose(space.id)}>
                            <span className="space-directory-icon">
                                <Icon aria-hidden />
                            </span>
                            <span className="space-directory-name">
                                <strong>{space.name}</strong>
                                <small>
                                    {space.parentId ? `${space.parentName} · 小组` : space.id ? (compactLabels ? "公司空间" : "公司 / 独立团队") : compactLabels ? "个人账户" : "个人钱包"}
                                    {space.role === "owner" ? " · 所有者" : ""}
                                </small>
                            </span>
                            {current ? <Check className="size-4 shrink-0" aria-label="当前空间" /> : null}
                            {space.availableMicrocredits !== undefined ? (
                                <span className="space-directory-amount">
                                    <strong>
                                        {teamCredits(space.availableMicrocredits)} <small>积分</small>
                                    </strong>
                                    {space.poolAvailableMicrocredits !== undefined ? <small>公共待分配 {teamCredits(space.poolAvailableMicrocredits)}</small> : null}
                                </span>
                            ) : null}
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

export function TeamSpacePopover({ children, onNavigate, placement = "bottomLeft" }: { children: ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>; onNavigate?: () => void; placement?: "bottomLeft" | "bottomRight" | "rightTop" }) {
    const [open, setOpen] = useState(false);
    const [inDrawer, setInDrawer] = useState(false);
    const { pathname } = useLocation();
    const userId = useUserStore((state) => state.user?.id || "");
    const id = useId();
    const popoverRef = usePopoverAnchorAlign(open);
    useEffect(() => setOpen(false), [pathname, userId]);
    const close = () => {
        setOpen(false);
        popoverRef.current?.nativeElement?.focus();
    };
    return (
        <Popover
            ref={popoverRef}
            open={open}
            onOpenChange={(visible) => {
                if (visible) setInDrawer(Boolean(popoverRef.current?.nativeElement?.closest(".ant-drawer-body")));
                setOpen(visible);
            }}
            trigger="click"
            placement={inDrawer && placement === "rightTop" ? "bottomLeft" : placement}
            align={!inDrawer && placement === "rightTop" ? { offset: [0, 0], targetOffset: [0, "-100%"] } : undefined}
            rootClassName="workspace-space-popover"
            destroyOnHidden
            getPopupContainer={(trigger) => trigger.closest<HTMLElement>(".ant-drawer-body") || document.body}
            content={<TeamSpaceDirectory key={userId} id={id} userId={userId} onClose={close} onNavigate={onNavigate} />}
        >
            {cloneElement(children, { "aria-haspopup": "dialog", "aria-expanded": open, "aria-controls": open ? id : undefined })}
        </Popover>
    );
}

function TeamSpaceDirectory({ id, userId, onClose, onNavigate }: { id: string; userId: string; onClose: () => void; onNavigate?: () => void }) {
    const creditsEnabled = useUserStore((state) => state.features.creditsEnabled);
    const overview = useSpaceCreditOverview();
    const [search, setSearch] = useState("");
    const searchRef = useRef<InputRef>(null);
    useEffect(() => {
        searchRef.current?.focus();
    }, []);
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const client = useQueryClient();
    const list = useQuery({ queryKey: teamKeys.list(userId), queryFn: ({ signal }) => listTeams(signal), enabled: Boolean(userId) && !creditsEnabled, staleTime: 15_000 });
    useEffect(() => {
        const refresh = () => void client.invalidateQueries({ queryKey: teamKeys.credits(userId) });
        window.addEventListener("wallet:updated", refresh);
        return () => {
            window.removeEventListener("wallet:updated", refresh);
        };
    }, [client, userId]);
    useEffect(() => {
        if (creditsEnabled) void client.invalidateQueries({ queryKey: teamKeys.credits(userId) });
    }, [client, creditsEnabled, userId]);
    const goto = (path: string) => {
        onClose();
        onNavigate?.();
        navigate(path);
    };
    const query = creditsEnabled ? overview : list;
    const spaces = creditsEnabled ? overview.data && creditRows(overview.data) : list.data;
    return (
        <section
            id={id}
            role="dialog"
            aria-label="切换空间"
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    onClose();
                }
            }}
        >
            <div className="space-directory">
                <header className="space-directory-header">
                    <h2>切换空间</h2>
                    <Button type="text" size="small" aria-label="关闭空间切换" icon={<X className="size-4" />} onClick={onClose} />
                </header>
                <Input className="space-directory-search" ref={searchRef} allowClear prefix={<Search aria-hidden />} aria-label="搜索空间" placeholder="搜索空间" value={search} onChange={(event) => setSearch(event.target.value)} />
                <div className="space-directory-scroll">
                    {query.isError ? (
                        <Alert type="error" title="空间列表读取失败" description={query.error.message} action={<Button onClick={() => void query.refetch()}>重试</Button>} />
                    ) : spaces ? (
                        <SpaceRows
                            compactLabels
                            spaces={spaces}
                            personalBalance={creditsEnabled ? overview.data?.personal.availableMicrocredits : undefined}
                            filter={search}
                            activeId={teamIdFromPath(pathname) || ""}
                            onChoose={(id) => goto(id ? `/teams/${encodeURIComponent(id)}` : "/")}
                        />
                    ) : (
                        <p className="space-directory-empty" role="status">
                            正在读取空间…
                        </p>
                    )}
                </div>
                <footer className="space-directory-footer">
                    <Button type="text" icon={<Plus className="size-4" />} onClick={() => goto("/teams?create=1")}>
                        创建空间
                    </Button>
                    {creditsEnabled ? (
                        <Button
                            type="text"
                            icon={<Wallet className="size-4" />}
                            onClick={() => {
                                onClose();
                                onNavigate?.();
                                openWorkspaceWallet();
                            }}
                        >
                            个人钱包
                        </Button>
                    ) : null}
                </footer>
            </div>
        </section>
    );
}

export function PersonalSpaceCreditOverview() {
    const visible = useUserStore((state) => Boolean(state.user) && state.features.teamsEnabled && state.features.creditsEnabled);
    const overview = useSpaceCreditOverview(true);
    const navigate = useNavigate();
    if (!visible) return null;
    const data = overview.isError ? undefined : overview.data;
    return (
        <section className="space-credit-home" aria-label="我的空间积分">
            <header>
                <div>
                    <h2>
                        <Layers2 className="size-4" aria-hidden />
                        我的空间积分
                    </h2>
                    <p>每个空间单独扣费，公共待分配积分由所有者划拨。</p>
                </div>
                <Link to="/teams">
                    管理空间 <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
            </header>
            {overview.isError ? (
                <Alert type="error" title="积分读取失败" description={overview.error.message} action={<Button onClick={() => void overview.refetch()}>重试</Button>} />
            ) : data ? (
                <div className="space-credit-home-list">
                    <SpaceRows spaces={creditRows(data)} personalBalance={data.personal.availableMicrocredits} onChoose={(id) => (id ? navigate(`/teams/${encodeURIComponent(id)}/wallet`) : openWorkspaceWallet())} />
                </div>
            ) : (
                <p className="space-directory-empty" role="status">
                    正在读取积分…
                </p>
            )}
        </section>
    );
}
