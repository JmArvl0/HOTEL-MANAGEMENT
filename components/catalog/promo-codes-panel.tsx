"use client";

import { BadgePercent } from "lucide-react";
import { ApprovalPanel, type ApprovalConfig } from "@/components/catalog/approval-panel";
import { PromoCodeForm } from "@/components/catalog/promo-code-form";
import { ModalAnswer, ModalRows } from "@/components/ui/modal-parts";
import { formatPeso } from "@/lib/format";
import { canProposePromoCode, canReviewPromoCode } from "@/lib/permissions";
import { promoOffer, promoRooms, promoRows, promoSentence, promoState, type PromoCode } from "@/lib/promo-codes";
import type { Role } from "@/lib/types";

const config: ApprovalConfig<PromoCode> = {
  endpoint: "/api/catalog/promo-codes", title: "Promo codes", one: "promo code", many: "promo codes", icon: BadgePercent,
  subtitle: {
    create: "Create discounts guests can use online. The Owner approves each code before it works.",
    review: "Approve the discounts guests can use online, and see what each code has given.",
  },
  empty: { create: "Create the first code. The Owner approves it before it works.", review: "Codes appear here when the Manager creates one." },
  messages: {
    approve: "Guests can use this code on its booking dates once you approve it.",
    reject: "The code will never work. The Manager sees your reason.",
    stop: "Guests can't use this code any more. Bookings that already have it keep their price.",
  },
  describe: (promo, { roomTypes, today }) => ({
    heading: promo.code, text: promoSentence(promo, roomTypes), state: promoState(promo, today),
    facts: [["Uses", promo.max_uses ? `${promo.uses} of ${promo.max_uses}` : promo.uses], ["Discount given", formatPeso(promo.discount_given)]],
  }),
  review: (promo, { roomTypes }) => <>
    <ModalAnswer label="Guests get" value={promoOffer(promo.discount_type, promo.discount_value)}>{promoRooms(promo, roomTypes)}, room charge only</ModalAnswer>
    <ModalRows rows={promoRows(promo)} />
  </>,
  Form: PromoCodeForm,
};

/** Promo codes follow the rate plan rules: Manager creates, Owner or Admin approves, any of them can stop one. */
export default function PromoCodesPanel({ role }: { role: Role }) {
  return <ApprovalPanel config={config} canCreate={canProposePromoCode(role)} canReview={canReviewPromoCode(role)} />;
}
