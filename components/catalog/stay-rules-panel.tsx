"use client";

import { ApprovalPanel, type ApprovalPanelProps } from "./approval-panel";
import { StayRuleForm } from "./stay-rule-form";
import { canProposeStayRule, canReviewStayRule } from "@/lib/permissions";

export default function StayRulesPanel({ role, navigation }: ApprovalPanelProps) {
  return <ApprovalPanel kind="stay" navigation={navigation} Form={StayRuleForm}
    canCreate={canProposeStayRule(role)} canReview={canReviewStayRule(role)} />;
}
