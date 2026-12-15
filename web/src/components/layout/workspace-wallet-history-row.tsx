import { Coins, CreditCard } from "lucide-react";
import { useTranslation } from "react-i18next";

import { formatCredits } from "@/constant/credits";
import { generationErrorMessage } from "@/lib/generation-error";
import { cn } from "@/lib/utils";
import type { WalletCreditEntry, WalletHistoryEntry } from "@/services/api/wallet";

const ledgerTitleKeys = {
    consume: "account.wallet.ledger.consume",
    refund: "account.wallet.ledger.refund",
    payment_topup: "account.wallet.ledger.paymentTopup",
    membership_bonus: "membership.bonus",
    redeem: "account.wallet.ledger.redeem",
    referral: "account.wallet.ledger.referral",
    admin_grant: "account.wallet.ledger.adminAdjustment",
    admin_adjustment: "account.wallet.ledger.adminAdjustment",
    signup_bonus: "account.wallet.ledger.signupBonus",
    team_transfer: "account.wallet.ledger.teamTransfer",
    checkin_bonus: "account.wallet.ledger.checkinBonus",
    checkin_expire: "account.wallet.ledger.checkinExpire",
} satisfies Record<WalletCreditEntry["type"], string>;

export function WalletHistoryRow({ entry }: { entry: WalletHistoryEntry }) {
    const { t } = useTranslation();
    const billing = entry.type === "billing" ? entry : null;
    const positive = entry.type !== "billing" && entry.amountMicrocredits > 0;
    const arkGroup = entry.scene === "ark_asset_group";
    const note = entry.note && (!billing || (arkGroup && billing.billingStatus === "settled")) && entry.type !== "team_transfer" ? generationErrorMessage(entry.note) : "";
    const title = arkGroup ? t("account.wallet.ledger.arkAssetGroup") : entry.type === "billing" ? t("account.wallet.ledger.consume") : t(ledgerTitleKeys[entry.type]);
    const status = billing && billing.billingStatus !== "settled" ? billing.billingStatus : null;
    const providerName = entry.type === "payment_topup" ? entry.paymentProviderName || entry.paymentProviderId : undefined;
    const source = providerName ? t("account.wallet.ledger.paymentSource", { channel: providerName }) : "";
    const description = [...new Set((arkGroup ? [note] : [source, entry.model, note]).filter((value) => value && value !== title))].join(" · ");

    return (
        <article className={cn("workspace-wallet-ledger-row", billing && "is-billing")}>
            <span className={cn("workspace-wallet-ledger-icon", positive ? "is-income" : "is-consume")} aria-hidden="true">
                {positive ? <Coins /> : <CreditCard />}
            </span>
            <div className="workspace-wallet-ledger-copy">
                <div className="workspace-wallet-ledger-heading">
                    <strong>{title}</strong>
                    {status === "refunded" ? <span className="workspace-wallet-ledger-status">{t("local.ui.ledgerReturned")}</span> : null}
                    {status && status !== "refunded" ? <span className="workspace-wallet-ledger-status is-pending">{t(status === "uncertain" ? "account.wallet.ledger.uncertain" : "account.wallet.ledger.pending")}</span> : null}
                </div>
                {description ? <span className="workspace-wallet-ledger-detail">{description}</span> : null}
            </div>
        </article>
    );
}

export function WalletHistoryAmount({ entry }: { entry: WalletHistoryEntry }) {
    // 预留是冻结额度，只有结算终态才能作为实际消费展示。
    const amount = entry.type !== "billing" ? entry.amountMicrocredits : entry.billingStatus === "settled" ? -entry.chargedMicrocredits : entry.billingStatus === "refunded" ? 0 : null;
    if (amount === null) {
        return <span className="workspace-wallet-ledger-placeholder">—</span>;
    }
    return (
        <span className={cn("workspace-wallet-ledger-amount", amount > 0 && "is-income")}>
            <b>
                {amount > 0 ? "+" : ""}
                {formatCredits(amount === 0 ? 0 : amount, 6)}
            </b>
        </span>
    );
}

export function WalletHistoryBalance({ entry }: { entry: WalletHistoryEntry }) {
    const unsettled = entry.type === "billing" && entry.billingStatus !== "settled" && entry.billingStatus !== "refunded";
    if (unsettled || entry.balanceAfterMicrocredits == null) {
        const hint = unsettled ? "结算后显示余额" : "历史余额未记录";
        return (
            <span className="workspace-wallet-ledger-placeholder" title={hint}>
                <span aria-hidden="true">—</span>
                <span className="sr-only">{hint}</span>
            </span>
        );
    }
    return <span className="workspace-wallet-ledger-amount">{formatCredits(entry.balanceAfterMicrocredits, 6)}</span>;
}
