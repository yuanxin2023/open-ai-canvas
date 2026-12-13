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
    const note = entry.note && entry.type !== "team_transfer" ? (arkGroup ? entry.note : generationErrorMessage(entry.note)) : "";
    const title = arkGroup ? t("account.wallet.ledger.arkAssetGroup") : entry.type === "billing" ? t("account.wallet.ledger.consume") : t(ledgerTitleKeys[entry.type]);
    let detail = "";
    if (billing) {
        const reserved = formatCredits(billing.reservedMicrocredits, 6);
        switch (billing.billingStatus) {
            case "settled":
                detail =
                    billing.refundedMicrocredits > 0
                        ? t("account.wallet.ledger.releasedDetail", { reserved, released: formatCredits(billing.refundedMicrocredits, 6) })
                        : billing.chargedMicrocredits > billing.reservedMicrocredits
                          ? t("account.wallet.ledger.supplementDetail", { reserved, supplement: formatCredits(billing.chargedMicrocredits - billing.reservedMicrocredits, 6) })
                          : t("account.wallet.ledger.reservedDetail", { reserved });
                break;
            case "refunded":
                detail = t("account.wallet.ledger.releasedDetail", { reserved, released: formatCredits(billing.refundedMicrocredits, 6) });
                break;
            case "uncertain":
                detail = t("account.wallet.ledger.uncertainDetail", { reserved });
                break;
            case "reserved":
            case "running":
                detail = t("account.wallet.ledger.pendingDetail", { reserved });
                break;
        }
    }
    const providerName = entry.type === "payment_topup" ? entry.paymentProviderName || entry.paymentProviderId : undefined;
    const source = providerName ? t("account.wallet.ledger.paymentSource", { channel: providerName }) : "";
    const description = [...new Set((arkGroup ? [note] : [source, entry.scene, entry.model, note]).filter((value) => value && value !== title))].join(" · ");
    const secondary = [description, detail].filter(Boolean).join(" · ");

    return (
        <article className={cn("workspace-wallet-ledger-row", billing && "is-billing")}>
            <span className={cn("workspace-wallet-ledger-icon", positive ? "is-income" : "is-consume")} aria-hidden="true">
                {positive ? <Coins /> : <CreditCard />}
            </span>
            <div className="workspace-wallet-ledger-copy">
                <strong>{title}</strong>
                {secondary ? <span className="workspace-wallet-ledger-detail">{secondary}</span> : null}
            </div>
        </article>
    );
}

export function WalletHistoryAmount({ entry }: { entry: WalletHistoryEntry }) {
    const { t } = useTranslation();
    // 预留是冻结额度，只有结算终态才能作为实际消费展示。
    const amount = entry.type !== "billing" ? entry.amountMicrocredits : entry.billingStatus === "settled" ? -entry.chargedMicrocredits : entry.billingStatus === "refunded" ? 0 : null;
    if (amount === null) {
        return <span className="workspace-wallet-ledger-pending">{t(entry.type === "billing" && entry.billingStatus === "uncertain" ? "account.wallet.ledger.uncertain" : "account.wallet.ledger.pending")}</span>;
    }
    return (
        <span className={cn("workspace-wallet-ledger-amount", amount > 0 && "is-income")}>
            <b>
                {amount > 0 ? "+" : ""}
                {formatCredits(amount === 0 ? 0 : amount, 6)}
            </b>
            <span className="workspace-wallet-ledger-unit">{t("local.ui.ledgerCreditsUnit")}</span>
        </span>
    );
}

export function WalletHistoryStatus({ entry }: { entry: WalletHistoryEntry }) {
    const { t } = useTranslation();
    const key =
        entry.type !== "billing"
            ? entry.amountMicrocredits > 0
                ? "local.ui.ledgerCredited"
                : entry.amountMicrocredits < 0
                  ? "local.ui.ledgerDeducted"
                  : "local.ui.ledgerRecorded"
            : entry.billingStatus === "settled"
              ? "local.ui.ledgerSettled"
              : entry.billingStatus === "refunded"
                ? "local.ui.ledgerReturned"
                : entry.billingStatus === "uncertain"
                  ? "account.wallet.ledger.uncertain"
                  : "account.wallet.ledger.pending";
    const income = entry.type !== "billing" && entry.amountMicrocredits > 0;
    const pending = entry.type === "billing" && ["reserved", "running", "uncertain"].includes(entry.billingStatus);
    return <span className={cn("workspace-wallet-ledger-status", income && "is-income", pending && "is-pending")}>{t(key)}</span>;
}
