import { approvalLabel, approvalRow, type ApprovalRow } from "./approval-workflow";
import { formatDetail } from "./approval-display";
import type { RecordItem } from "./types";

export type DecisionData = { items: RecordItem[]; timeZone: string; at: number };
export const decisionQueues = {
  pending: "Awaiting decision", critical: "Critical", execution: "Awaiting execution", history: "Decision history",
};
export type DecisionQueue = keyof typeof decisionQueues;

export const blankFilters = { department: "", severity: "", type: "", status: "", execution: "", from: "", to: "" };

function timestamp(value: unknown) {
  const ms = Date.parse(String(value ?? ""));
  return Number.isFinite(ms) ? ms : null;
}

export function decisionIndex({ items, timeZone }: DecisionData, actorId: string) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  // Approved credits that wait are here whoever approved them: only the Owner can apply one above the Manager limit.
  const rows = items.map(item => ({ item, row: approvalRow(item, "owner", actorId) }))
    .filter(({ item, row }) => item.authority_level === "owner" || row.command === "financial-execute").map(({ item, row }) => {
    const escalated = timestamp(item.owner_escalated_at);
    const reviewed = timestamp(item.owner_reviewed_at ?? item.reviewed_at);
    const date = row.pending ? escalated : reviewed;
    const awaiting = item.status === "approved" && item.execution_status === "awaiting_execution";
    const stage = row.pending ? "Awaiting decision" : awaiting && row.type === "guest_compensation" ? "Awaiting credit"
      : item.status === "approved" ? row.step : approvalLabel(item.status);
    const search = [row.title, row.reference, item.guest_name, approvalLabel(item.department), item.reason,
      item.owner_escalation_reason, item.decision_reason, item.requester_name, item.escalator_name, item.reviewer_name,
      item.current_room, item.current_room_type, formatDetail(item.requested_action), stage].join(" ").toLowerCase();
    // The only thing carried out here is an approved credit. Rooms, stays and refunds stay with their own screens.
    return { ...row, canApplyCredit: row.command === "financial-execute", command: undefined, step: stage, escalated, reviewed, day: date === null ? "" : day.format(date), awaiting, search,
      critical: row.pending && item.severity === "critical",
      canDecide: row.owner && item.requested_by !== actorId && Number(item.version) > 0 };
  });
  const pending = rows.filter(r => r.pending).sort((a, b) => Number(b.critical) - Number(a.critical)
    || (a.escalated ?? Infinity) - (b.escalated ?? Infinity) || a.id.localeCompare(b.id));
  const history = rows.filter(r => !r.pending).sort((a, b) => (b.reviewed ?? 0) - (a.reviewed ?? 0) || a.id.localeCompare(b.id));
  return { pending, critical: pending.filter(r => r.critical), history, execution: history.filter(r => r.awaiting) };
}
export type DecisionRow = ReturnType<typeof decisionIndex>["pending"][number];

export function filterDecisions(rows: DecisionRow[], filters: typeof blankFilters, query: string) {
  const term = query.trim().toLowerCase();
  return rows.filter(row => (!term || row.search.includes(term))
    && (!filters.department || filters.department === row.item.department)
    && (!filters.type || filters.type === row.type)
    && (!filters.severity || filters.severity === row.item.severity)
    && (!filters.status || filters.status === row.item.status)
    && (!filters.execution || filters.execution === row.item.execution_status)
    && (!filters.from || row.day >= filters.from)
    && (!filters.to || (row.day && row.day <= filters.to)));
}

export function afterAuthorization(row: ApprovalRow) {
  if (row.escalation) return "This records coordination of the guest issue. Service fulfillment remains separate.";
  if (row.type === "refund_exception") return "This creates a pending refund request. Payment is separate.";
  if (row.type === "guest_compensation") return "This does not change the bill yet. You apply the credit after this, under Awaiting execution.";
  if (row.roomChange && row.financials?.responsibility === "guest" && Number(row.financials.difference) > 0)
    return "Front Desk must record guest acceptance before applying the paid change.";
  return "Front Desk must apply the approved change separately.";
}

export function decisionReceipt(row: ApprovalRow, status: string, execution: string) {
  if (status === "rejected") return "Rejected. The reason is on record.";
  if (execution === "executed") return row.escalation ? "Authorized. Guest coordination recorded." : "Authorized and executed.";
  if (execution === "not_required") return "Authorized. No further action required.";
  if (execution !== "awaiting_execution") return "Authorized. Check history for the latest status.";
  if (row.type === "refund_exception") return "Authorized. Refund pending, no payment issued here.";
  if (row.type === "guest_compensation") return "Authorized. Now apply the credit under Awaiting execution.";
  return "Authorized. " + afterAuthorization(row);
}
