import { finishedChecklist, roomChecklist } from "@/lib/room-checklist";
import type { AttentionRole, Place } from "./attention";
import type { Graph } from "./graph";

/**
 * What a person can confirm inside HAVEN AI. The AI may only point at one of these. It never sends one:
 * the person presses it, reads what will change and confirms. The request then goes to the same route as the
 * button on the real page, so that route's role, status and audit rules still decide.
 * Keep this file free of server imports.
 */
export type ActionKind = "task-take" | "task-start" | "task-finish" | "inspect-pass" | "inspect-fail" | "request-start" | "request-done" | "request-approve" | "request-decline"
  | "repair-claim" | "repair-start" | "repair-close" | "rate-approve" | "rate-decline" | "nightly-approve" | "nightly-decline";
const CARE: AttentionRole[] = ["housekeeping"], REPAIR: AttentionRole[] = ["maintenance"], OWNER: AttentionRole[] = ["owner"], DESK: AttentionRole[] = ["front_desk"], MANAGER: AttentionRole[] = ["manager"];
export const ACTION_ROLES: Record<ActionKind, readonly AttentionRole[]> = {
  "task-take": CARE, "task-start": CARE, "task-finish": CARE, "inspect-pass": MANAGER, "inspect-fail": MANAGER, "request-start": [...CARE, ...DESK], "request-done": [...CARE, ...DESK], "request-approve": DESK, "request-decline": DESK,
  "repair-claim": REPAIR, "repair-start": REPAIR, "repair-close": REPAIR,
  "rate-approve": OWNER, "rate-decline": OWNER, "nightly-approve": OWNER, "nightly-decline": OWNER,
};

export interface HavenAction {
  kind: ActionKind;
  /** The record it changes. */
  id: string;
  /** The button, such as "Start cleaning room 203". It can reach the AI, so it never has a guest name or a written note. */
  label: string;
  /** The button on screen when the label alone is not clear. It may hold what the guest asked for, so it never reaches the AI. */
  shown?: string;
  /** What will change, shown before the person confirms. */
  effect: string;
}

const decide = (decision: "approve" | "reject") => (reason: string) => ({ decision, reason });
const nothing = () => ({});
const SEND: Record<ActionKind, { path: (id: string) => string; body: (reason: string, id: string, key: string) => object; done: string; reason?: true; /** What the person says is true by confirming. */ checks?: readonly string[] }> = {
  "task-take": { path: id => `/api/housekeeping/tasks/${id}/assign`, body: () => ({ reason: "Self-claimed from HAVEN AI" }), done: "It is on your list now." },
  "task-start": { path: id => `/api/housekeeping/tasks/${id}/start`, body: nothing, done: "Started." },
  "task-finish": { path: id => `/api/housekeeping/tasks/${id}/complete`, body: () => finishedChecklist(false), done: "Cleaning is finished.", checks: [...roomChecklist.map(item => item.label), "No damage found"] },
  "inspect-pass": { path: id => `/api/housekeeping/tasks/${id}/inspect`, body: (_, __, key) => ({ result: "passed", idempotencyKey: key }), done: "Saved." },
  "inspect-fail": { path: id => `/api/housekeeping/tasks/${id}/inspect`, body: (reason, _, key) => ({ result: "failed", reason, idempotencyKey: key }), done: "Sent back to Housekeeping.", reason: true },
  "request-start": { path: id => `/api/guest-requests/${id}/progress`, body: () => ({ action: "start" }), done: "Started." },
  "request-done": { path: id => `/api/guest-requests/${id}/progress`, body: () => ({ action: "complete" }), done: "Marked as done." },
  "request-approve": { path: () => "/api/front-desk/guest-requests/review", body: (_, id) => ({ batchId: id, decision: "approve" }), done: "Approved. The team can start." },
  "request-decline": { path: () => "/api/front-desk/guest-requests/review", body: (note, id) => ({ batchId: id, decision: "reject", note }), done: "Declined. The guest was told.", reason: true },
  "repair-claim": { path: id => `/api/maintenance/orders/${id}/assign`, body: nothing, done: "It is on your list now." },
  "repair-start": { path: id => `/api/maintenance/orders/${id}/start`, body: nothing, done: "Started." },
  "repair-close": { path: id => `/api/maintenance/orders/${id}/close`, body: nothing, done: "Closed." },
  "rate-approve": { path: id => `/api/catalog/room-types/rate-proposals/${id}/review`, body: decide("approve"), done: "Approved. New bookings use this rate.", reason: true },
  "rate-decline": { path: id => `/api/catalog/room-types/rate-proposals/${id}/review`, body: decide("reject"), done: "Declined. The rate did not change.", reason: true },
  "nightly-approve": { path: id => `/api/catalog/rate-plans/${id}/review`, body: decide("approve"), done: "Approved. New bookings use this rate.", reason: true },
  "nightly-decline": { path: id => `/api/catalog/rate-plans/${id}/review`, body: decide("reject"), done: "Declined. The rate did not change.", reason: true },
};
export const REASON_MIN = 3;
export const needsReason = (action: HavenAction) => SEND[action.kind].reason === true;
export const checksOf = (action: HavenAction) => SEND[action.kind].checks ?? [];
export const doneText = (action: HavenAction) => SEND[action.kind].done;
/** `key` stays the same for one card, so a second press never saves twice. */
export const actionRequest = (action: HavenAction, reason = "", key = "") => ({ url: SEND[action.kind].path(encodeURIComponent(action.id)), body: SEND[action.kind].body(reason.trim(), action.id, key) });

/** A problem report the AI prepared from the person's own words. The person can change it before it is sent. */
export const REPORT_PRIORITIES = ["normal", "high", "urgent"] as const;
export type ReportPriority = (typeof REPORT_PRIORITIES)[number];
export const REPORT_MAX = 1000;
export interface ProblemReport {
  /** Housekeeping reports through a cleaning task. The other roles report on the room itself. */
  via: "task" | "room";
  id: string;
  room: string;
  problem: string;
  /** The person always chooses this, because a serious problem blocks the room. */
  priority: ReportPriority | null;
}
export const reportRequest = (report: ProblemReport, idempotencyKey: string) => {
  const shared = { description: report.problem.trim(), priority: report.priority, category: "general", idempotencyKey };
  return report.via === "task"
    ? { url: `/api/housekeeping/tasks/${encodeURIComponent(report.id)}/maintenance`, body: shared }
    : { url: "/api/maintenance/orders", body: { ...shared, roomId: report.id, targetType: "room" } };
};

/** What Front Desk can do for a guest by room number. The first three are confirmed in the conversation. The others open their own screen. */
export const STAY_STEPS = ["extend", "change-room", "request", "check-in", "check-out", "payment"] as const;
export type StayStepName = (typeof STAY_STEPS)[number];
export const REQUEST_TEAMS = ["housekeeping", "maintenance", "front_desk"] as const;
export type RequestTeam = (typeof REQUEST_TEAMS)[number];
/** Filled by HAVEN from the stay in that room. The guest's name goes to the person only, never to the AI. */
export interface StayStep {
  step: StayStepName; reservationId: string; guest: string; room: string; roomType: string; checkIn: string; checkOut: string;
  newCheckOut?: string; newRoom?: string; reason?: string; request?: string; team?: RequestTeam;
}

/** What the Ask route attaches to an answer. */
export interface Offer { actions: HavenAction[]; report: ProblemReport | null; pages: Place[]; stay: StayStep | null; graph: Graph | null }
