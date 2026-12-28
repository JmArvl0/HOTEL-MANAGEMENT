import type { StayTimeProposal } from "./stay-time";
import type { RecordItem, Role } from "./types";
import { approvalKind, compareApprovalUrgency } from "./approval-display";
import { canExecuteManagerApproval, canExecuteManagerFinancialApproval, canReviewManagerApprovals } from "./permissions";
import { financialDifference, type RoomTypeChangeFinancials } from "./room-type-change-reasons";

export type ApprovalCommand = "approve" | "reject" | "escalate-owner" | "execute" | "record-acceptance" | "financial-execute";
export type ApprovalResult = { error: string; roomRequired?: boolean; uncertain?: boolean } | undefined;
export type SaveApproval = (item: RecordItem, command: ApprovalCommand, input: string) => Promise<ApprovalResult>;

export const approvalTypes: [string, string[]][] = [
  ["Operational", ["room_upgrade", "room_type_exception", "reservation_modification", "early_check_in", "late_checkout", "stay_extension"]],
  ["Financial", ["guest_compensation", "refund_exception", "checkout_exception"]],
  ["Escalation", ["guest_escalation"]],
];
const executionLabels: Record<string, string> = {
  room_upgrade: "Assign upgraded room", room_type_exception: "Continue check-in",
  reservation_modification: "Apply changes", early_check_in: "Apply early check-in",
  late_checkout: "Apply late checkout", checkout_exception: "Confirm departure", stay_extension: "Extend stay",
};

export function approvalLabel(value: unknown) {
  const text = String(value ?? "").replaceAll("_", " ");
  return text === "front desk" ? "Front Desk" : text.charAt(0).toUpperCase() + text.slice(1);
}

type Proposal = {
  financials?: RoomTypeChangeFinancials;
  stayExtension?: {
    currentCheckOut: string; requestedCheckOut: string; nights: number; rate: number | null;
    nightlyRates?: { date: string; rate: number }[]; additionalAmount: number; projectedTotal: number;
    roomConflict: boolean; roomNumber: string; roomType: string;
  };
  stayTime?: StayTimeProposal;
  roomType?: string; originalRoomType?: string; requestedRoomType?: string; requestedRoomNumber?: string;
  amount?: number; requestedUntil?: string; requestedTime?: string;
};

// Classify a row once. Counts, queue membership, next step and action eligibility must agree.
export function approvalRow(item: RecordItem, role: Role, actorId: string) {
  const type = String(item.request_type);
  const proposal = (item.requested_action ?? {}) as Proposal;
  const roomChange = type === "room_upgrade" || type === "room_type_exception";
  const financials = roomChange ? proposal.financials : undefined;
  const extension = type === "stay_extension" ? proposal.stayExtension : undefined;
  const missingSnapshot = (roomChange && !financials) || (type === "stay_extension" && !extension);
  const pending = item.status === "pending";
  const owner = pending && item.authority_level === "owner";
  // Set only on the Manager's list. Above it, the Owner decides and applies the credit.
  const overLimit = type === "guest_compensation" && item.manager_limit != null
    && Number(proposal.amount) > Number(item.manager_limit);
  const review = pending && !owner && canReviewManagerApprovals(role) && item.requested_by !== actorId;
  const canEscalate = review && (overLimit || item.severity === "critical" || item.severity === "high");
  const urgent = pending && (item.severity === "critical" || item.severity === "high");
  const escalation = approvalKind(type) === "escalation";
  const awaiting = item.status === "approved" && item.execution_status === "awaiting_execution";
  const operational = awaiting && Object.hasOwn(executionLabels, type);
  const acceptance = operational && type === "room_upgrade" && financials?.responsibility === "guest"
    && financialDifference(financials) > 0 && !item.guest_accepted_at;
  const execute = operational && canExecuteManagerApproval(role);
  const credit = awaiting && type === "guest_compensation" && !overLimit && canExecuteManagerFinancialApproval(role);
  const completed = item.status === "approved" && (item.execution_status === "executed" || item.execution_status === "not_required");
  const command: ApprovalCommand | undefined = execute ? acceptance ? "record-acceptance" : "execute"
    : credit ? "financial-execute" : undefined;
  const tracking = role === "housekeeping" || role === "maintenance";
  const step = pending && tracking ? "Awaiting decision" : owner ? "Awaiting Owner" : review ? "Needs review" : pending ? "Awaiting Manager"
    : completed ? "Completed" : acceptance ? "Guest acceptance needed"
    : operational ? execute ? "Ready to execute" : "With Front Desk"
    : awaiting && overLimit ? "With Owner" : credit ? "Credit to apply" : awaiting && type === "refund_exception" ? "Awaiting refund"
    : awaiting ? type === "guest_compensation" ? "Awaiting credit" : "Awaiting execution"
    : item.execution_status === "cancelled" ? "Cancelled" : approvalLabel(item.status);
  const action = command === "record-acceptance" ? "Record guest acceptance"
    : command === "financial-execute" ? "Apply credit" : executionLabels[type];
  const title = approvalLabel(type);
  const reference = String(item.reservation_reference || item.guest_name || item.requester_name || approvalLabel(item.department) || "Operational issue");
  const search = [item.reservation_reference, item.guest_name, item.current_room, item.current_room_type, item.reason,
    item.requester_name, item.reviewer_name, item.decision_reason, item.owner_escalation_reason, title, approvalLabel(item.department),
    proposal.requestedRoomType, proposal.roomType, proposal.requestedRoomNumber, step].join(" ").toLowerCase();
  return { item, id: item.id, title, type, reference, proposal, extension, financials, missingSnapshot, roomChange,
    review, urgent, overLimit, canEscalate, owner, pending, escalation, completed, command, step, action, search };
}

export type ApprovalRow = ReturnType<typeof approvalRow>;
export const queues = {
  financial: (r: ApprovalRow) => r.item.status === "approved" && r.item.execution_status === "awaiting_execution"
    && (r.type === "guest_compensation" || r.type === "refund_exception"),
  review: (r: ApprovalRow) => r.review,
  urgent: (r: ApprovalRow) => r.review && r.urgent,
  escalations: (r: ApprovalRow) => r.review && r.escalation,
  owner: (r: ApprovalRow) => r.owner,
  pending: (r: ApprovalRow) => r.pending,
  ready: (r: ApprovalRow) => r.command === "execute",
  acceptance: (r: ApprovalRow) => r.command === "record-acceptance",
  completed: (r: ApprovalRow) => r.completed,
  decided: (r: ApprovalRow) => !r.pending,
  all: () => true,
};
export type ApprovalQueue = keyof typeof queues;

export function orderApprovals(a: ApprovalRow, b: ApprovalRow) {
  const rank = (row: ApprovalRow) => row.review || row.command ? 0 : row.pending ? 1 : 2;
  const priority = rank(a) - rank(b);
  if (priority || rank(a) === 2) return priority;
  return compareApprovalUrgency(a.item, b.item);
}
