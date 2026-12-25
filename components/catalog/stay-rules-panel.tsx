"use client";

import { CalendarRange } from "lucide-react";
import { ApprovalPanel, type ApprovalConfig } from "@/components/catalog/approval-panel";
import { StayRuleForm } from "@/components/catalog/stay-rule-form";
import { formatStayDate } from "@/lib/format";
import { canProposeStayRule, canReviewStayRule } from "@/lib/permissions";
import { stayRuleName, stayRuleSentence, stayRuleState, stayRuleTitle, type StayRule } from "@/lib/stay-rules";
import type { Role } from "@/lib/types";

const config: ApprovalConfig<StayRule> = {
  endpoint: "/api/catalog/stay-rules", title: "Stay rules", one: "stay rule", many: "stay rules", icon: CalendarRange,
  subtitle: {
    create: "Set a minimum stay or stop check-ins on busy dates. The Owner approves each rule before it works.",
    review: "Approve the minimum stays and no check-in dates that apply to online bookings.",
  },
  empty: { create: "Create the first rule. The Owner approves it before it works.", review: "Rules appear here when the Manager creates one." },
  messages: {
    approve: "New online bookings follow this rule once you approve it. Existing bookings don't change.",
    reject: "The rule will never apply. The Manager sees your reason.",
    stop: "New online bookings no longer follow this rule.",
  },
  describe: (rule, { roomTypes, today }) => ({
    heading: stayRuleTitle(rule), name: stayRuleName(rule), text: stayRuleSentence(rule, roomTypes), state: stayRuleState(rule, today),
    stub: rule.kind === "min_stay" ? [String(rule.min_nights), "nights or more"] : ["Closed", "to new arrivals"],
    facts: [["First arrival", formatStayDate(rule.start_date)], ["Last arrival", formatStayDate(rule.end_date)]],
  }),
  Form: StayRuleForm,
};

/** Stay rules follow the rate plan rules: Manager creates, Owner or Admin approves, any of them can stop one. */
export default function StayRulesPanel({ role }: { role: Role }) {
  return <ApprovalPanel config={config} canCreate={canProposeStayRule(role)} canReview={canReviewStayRule(role)} />;
}
