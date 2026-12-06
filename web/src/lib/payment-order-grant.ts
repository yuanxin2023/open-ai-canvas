import { formatCredits } from "@/constant/credits";
import type { PaymentOrder } from "@/services/api/payments";
import { translate } from "@/i18n";

/** 订单发放的会员、积分与新人赠送描述。 */
export function paymentOrderGrantLabel(order: Pick<PaymentOrder, "productKind" | "creditsMicrocredits" | "newcomerBonusMicrocredits" | "membershipDays" | "membershipGroup">) {
    if (order.productKind === "membership") return translate("membership.offer", { days: order.membershipDays, group: order.membershipGroup, credits: formatCredits(order.creditsMicrocredits, 6) });
    return `${formatCredits(order.creditsMicrocredits, 6)} 积分${order.newcomerBonusMicrocredits ? ` + 新人赠送 ${formatCredits(order.newcomerBonusMicrocredits)} 积分` : ""}`;
}
