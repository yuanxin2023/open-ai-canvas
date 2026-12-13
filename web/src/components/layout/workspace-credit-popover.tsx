import { Button, ConfigProvider, Input, Popover, type PopoverProps } from "antd";
import { ArrowRight, CreditCard, Gift, Info, Sparkles, X } from "lucide-react";
import { cloneElement, useEffect, useState, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { WorkspaceCreditGiftMark } from "@/components/layout/workspace-credit-gift-mark";
import { formatCredits } from "@/constant/credits";
import { useWalletBalance } from "@/hooks/use-wallet-balance";
import { useCreditRedemption } from "@/hooks/use-credit-redemption";
import { usePopoverAnchorAlign } from "@/hooks/use-popover-anchor-align";
import { getWorkspaceAntThemeConfig } from "@/lib/app-theme";
import { openWorkspaceWallet } from "@/lib/workspace-wallet";

const HOVER_POINTER_QUERY = "(hover: hover) and (pointer: fine)";
const workspaceCreditTheme = getWorkspaceAntThemeConfig();

function CreditInfo({ label, open, onOpenChange, children, placement = "bottomRight" }: { label: string; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode; placement?: PopoverProps["placement"] }) {
    return (
        <Popover
            trigger={["hover", "focus", "click"]}
            placement={placement}
            align={{ overflow: { adjustX: true, adjustY: true, shiftX: true } }}
            rootClassName="workspace-credit-help-popover"
            getPopupContainer={(anchor) => anchor.closest<HTMLElement>(".workspace-credit-panel") || document.body}
            open={open}
            onOpenChange={onOpenChange}
            content={
                <div className="workspace-credit-help-content" role="dialog" aria-label={label}>
                    {children}
                </div>
            }
        >
            <button type="button" className="workspace-credit-info" aria-label={label} aria-expanded={open}>
                <Info aria-hidden />
            </button>
        </Popover>
    );
}

export function WorkspaceCreditPopover({ userId, variant, trigger = "hover", children }: { userId: string; variant?: "topbar"; trigger?: "hover" | "click"; children?: ReactElement<ButtonHTMLAttributes<HTMLButtonElement>> }) {
    const { t } = useTranslation();
    const topbar = variant === "topbar";
    const { availableMicrocredits, reservedMicrocredits, checkinAvailableMicrocredits, policy } = useWalletBalance(userId);
    const [open, setOpen] = useState(false);
    const [activeInfo, setActiveInfo] = useState<"available" | "frozen" | "daily" | "checkin" | null>(null);
    const popoverRef = usePopoverAnchorAlign(open);
    const [canHover, setCanHover] = useState(() => typeof window !== "undefined" && window.matchMedia(HOVER_POINTER_QUERY).matches);
    const { code, setCode, normalizedCode, redeeming, redeem } = useCreditRedemption(userId);
    const balance = availableMicrocredits === null ? "--" : formatCredits(availableMicrocredits);
    const frozenBalance = reservedMicrocredits === null ? "--" : formatCredits(reservedMicrocredits);
    const checkinBalance = checkinAvailableMicrocredits === null ? "--" : formatCredits(checkinAvailableMicrocredits, 2);
    const dailyBonus = policy === null ? "--" : formatCredits(policy.checkinBonusMicrocredits, 2);
    useEffect(() => {
        const media = window.matchMedia(HOVER_POINTER_QUERY);
        const updateCanHover = () => {
            setCanHover(media.matches);
            setOpen(false);
        };
        media.addEventListener("change", updateCanHover);
        return () => media.removeEventListener("change", updateCanHover);
    }, []);
    const close = () => {
        setOpen(false);
        popoverRef.current?.nativeElement?.focus();
    };
    useEffect(() => {
        if (!open) setActiveInfo(null);
    }, [open]);
    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            if (activeInfo) {
                setActiveInfo(null);
                return;
            }
            setOpen(false);
            popoverRef.current?.nativeElement?.focus();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [activeInfo, open, popoverRef]);
    return (
        <ConfigProvider theme={workspaceCreditTheme}>
            <Popover
                ref={popoverRef}
                trigger={trigger === "click" ? "click" : canHover ? "hover" : topbar ? [] : "click"}
                placement={canHover ? "bottomRight" : "bottom"}
                align={{ overflow: { adjustX: true, adjustY: true, shiftX: true } }}
                rootClassName="workspace-credit-popover"
                open={open}
                onOpenChange={setOpen}
                content={
                    <div className="workspace-credit-panel" role="dialog" aria-label="我的积分">
                        <div className="workspace-credit-panel-heading">
                            <div>
                                <div className="workspace-credit-panel-title">我的积分</div>
                                <div className="workspace-credit-panel-description">兑换后余额自动刷新</div>
                            </div>
                            <Button type="text" size="small" className="workspace-credit-close" aria-label="关闭积分气泡" icon={<X aria-hidden />} onClick={close} />
                        </div>
                        <div className="workspace-credit-summary">
                            <div className="workspace-credit-summary-item" aria-label={`可用积分 ${balance}`}>
                                <span>
                                    可用积分
                                    <CreditInfo label="可用积分说明" open={open && activeInfo === "available"} onOpenChange={(next) => setActiveInfo((current) => (next ? "available" : current === "available" ? null : current))}>
                                        <p>包含充值、兑换积分和签到积分。</p>
                                    </CreditInfo>
                                </span>
                                <strong>{balance}</strong>
                            </div>
                            <div className="workspace-credit-summary-item" aria-label={`签到积分 ${checkinBalance}`}>
                                <span>
                                    签到积分
                                    <CreditInfo label="签到积分余额说明" open={open && activeInfo === "checkin"} onOpenChange={(next) => setActiveInfo((current) => (next ? "checkin" : current === "checkin" ? null : current))}>
                                        <p>执行生成任务会优先扣除签到积分。</p>
                                    </CreditInfo>
                                </span>
                                <strong>{checkinBalance}</strong>
                            </div>
                            <div className="workspace-credit-summary-item workspace-credit-summary-frozen" aria-label={`冻结积分 ${frozenBalance}`}>
                                <span>
                                    冻结积分
                                    <CreditInfo label="冻结积分说明" placement="right" open={open && activeInfo === "frozen"} onOpenChange={(next) => setActiveInfo((current) => (next ? "frozen" : current === "frozen" ? null : current))}>
                                        <p>
                                            生图失败后积分冻结，
                                            <br />
                                            管理员审核后释放。
                                        </p>
                                    </CreditInfo>
                                </span>
                                <strong>{frozenBalance}</strong>
                            </div>
                        </div>
                        <div className="workspace-credit-daily-bonus" aria-label={`每日签到赠送 ${dailyBonus} 免费积分`}>
                            <span className="workspace-credit-daily-icon">
                                <Gift aria-hidden />
                            </span>
                            <div className="workspace-credit-daily-bonus-copy">
                                <strong>每日签到领积分</strong>
                                <CreditInfo label="每日签到积分说明" open={open && activeInfo === "daily"} onOpenChange={(next) => setActiveInfo((current) => (next ? "daily" : current === "daily" ? null : current))}>
                                    <p>每日签到额度随套餐权益提升，具体赠送积分以套餐说明为准。</p>
                                    <button
                                        type="button"
                                        className="workspace-credit-help-link"
                                        onClick={() => {
                                            setOpen(false);
                                            openWorkspaceWallet();
                                        }}
                                    >
                                        查看套餐 <ArrowRight aria-hidden />
                                    </button>
                                </CreditInfo>
                            </div>
                            <strong className="workspace-credit-daily-bonus-amount">{policy === null ? dailyBonus : `+${dailyBonus}`}</strong>
                        </div>

                        <div className="workspace-credit-redeem-heading">
                            <span>兑换码兑换</span>
                            <small>32 位兑换码</small>
                        </div>
                        <div className="workspace-credit-actions">
                            <div className="workspace-credit-redeem-row">
                                <Input aria-label="兑换码" autoComplete="off" maxLength={32} placeholder="输入兑换码" value={code} disabled={redeeming} onChange={(event) => setCode(event.target.value)} onPressEnter={() => void redeem()} />
                                <Button loading={redeeming} disabled={normalizedCode.length !== 32} onClick={() => void redeem()}>
                                    兑换
                                </Button>
                            </div>
                            <Button
                                className="workspace-credit-purchase-button"
                                icon={<CreditCard aria-hidden />}
                                onClick={() => {
                                    setOpen(false);
                                    openWorkspaceWallet();
                                }}
                            >
                                <span className="workspace-credit-purchase-label">购买积分与套餐</span>
                                <ArrowRight className="workspace-credit-purchase-arrow" aria-hidden />
                            </Button>
                        </div>
                    </div>
                }
            >
                {children ? (
                    cloneElement(children, { "aria-expanded": open })
                ) : (
                    <button
                        type="button"
                        className={topbar ? "app-workspace-topbar-credit-pill" : "app-workspace-credit-button"}
                        aria-label={trigger === "click" ? `查看积分与兑换码，当前余额 ${balance}` : topbar ? t("shell.openWallet", { balance }) : canHover ? `购买积分与套餐，当前余额 ${balance}` : `查看积分与兑换码，当前余额 ${balance}`}
                        aria-expanded={trigger === "click" ? open : canHover || topbar ? undefined : open}
                        onClick={() => {
                            if (trigger === "click") return;
                            if (!canHover && !topbar) return;
                            setOpen(false);
                            openWorkspaceWallet();
                        }}
                    >
                        {topbar ? (
                            <>
                                <WorkspaceCreditGiftMark />
                                <span>{t("shell.credits")}</span>
                                <strong>{balance}</strong>
                            </>
                        ) : (
                            <>
                                <Sparkles aria-hidden />
                                <span>{balance}</span>
                            </>
                        )}
                    </button>
                )}
            </Popover>
        </ConfigProvider>
    );
}
