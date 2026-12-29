"use client";

import { ApprovalPanel, type ApprovalPanelProps } from "./approval-panel";
import { PromoCodeForm } from "./promo-code-form";
import { canProposePromoCode, canReviewPromoCode } from "@/lib/permissions";

export default function PromoCodesPanel({ role, navigation }: ApprovalPanelProps) {
  return <ApprovalPanel kind="promo" navigation={navigation} Form={PromoCodeForm}
    canCreate={canProposePromoCode(role)} canReview={canReviewPromoCode(role)} />;
}
