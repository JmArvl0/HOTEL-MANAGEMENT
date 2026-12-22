// Early check-in and late checkout (plan Task 26). The database decides every figure, limit and
// approver; this file holds the shapes and the words staff see.
export const STAY_TIME_KINDS = ["early_check_in", "late_checkout"] as const;
export type StayTimeKind = (typeof STAY_TIME_KINDS)[number];
export type StayTimeRole = "front_desk" | "manager" | "owner";
export const FEE_MODES = ["none", "flat", "per_hour", "percent"] as const;

export type StayTimeRule = {
  standardTime: string; freeMinutes: number | null; feeMode: (typeof FEE_MODES)[number] | null; feeCode: string | null; postToBill: boolean;
  feePercent: number | null; feeFirstMinutes: number | null; feeLaterPercent: number | null;
  turnoverMinutes: number | null; approvalAlwaysRequired: boolean; escalateMinutes: number | null; managerActionMinutes: number | null; ruleVersion: number;
  /** managerWaiver is a percentage of the fee. Front Desk never waives. */
  frontDeskMinutes: number | null; managerMinutes: number | null; managerWaiver: number | null; limitVersion: number;
};
export type StayTimeCleaning = { id: string; name: string; minutes: number | null; confirmedAt: string | null; confirmedBy: string | null; version: number };
export type StayTimeSettings = { rules: Record<StayTimeKind, StayTimeRule>; fees: { code: string; name: string; unitAmount: number }[]; roomTypes: StayTimeCleaning[] };

type FeeOutcome = "not_set" | "not_due" | "no_rate" | "agreed" | "waived" | "waiver_requested" | "declined";
export type StayTimeDecision = {
  id: string; status: "approved" | "escalated" | "rejected" | "declined" | "superseded"; requestedFor: string;
  feeOutcome: FeeOutcome; feeAmount: number; waivedAmount: number; feeHeld: boolean; canReportDelay: boolean; charged: boolean; decidedRole: string | null; at: string;
};
export type StayTimeQuote = {
  kind: StayTimeKind; standardTime: string; date: string; roomNumber: string | null; frontDeskMinutes: number | null; history: StayTimeDecision[];
  requestedFor?: string; minutes?: number; blocker?: string | null; authority?: StayTimeRole; managerWaiver?: number | null;
  feeState?: "not_set" | "not_due" | "no_rate" | "due"; feeAmount?: number; postToBill?: boolean;
  fee?: { name?: string; mode: string | null; unitAmount?: number; quantity?: number; percent?: number; nightlyRate?: number; night?: string; freeMinutes: number | null; billableMinutes: number };
};
export type StayTimeResult = { id: string; status: StayTimeDecision["status"]; authority?: StayTimeRole; approvalId: string | null; feeAmount: number; feeOutcome: FeeOutcome; charged: boolean };
/** The terms stamped on a request that went to a Manager or the Owner. */
export type StayTimeProposal = {
  time: string; standardTime: string; minutes: number; feeState: string; feeAmount: number; feeOutcome: FeeOutcome; waivedAmount?: number;
  postToBill: boolean; waiverReason: string | null; roomNumber: string | null;
};

export type OverstayStage = "past_checkout" | "escalated" | "manager_needed";
export const OVERSTAY_ACTIONS = ["more_time", "extend", "guest_left", "check_again"] as const;
export type OverstayAction = (typeof OVERSTAY_ACTIONS)[number];
export type Overstay = {
  reservationId: string; reference: string; guestName: string | null; roomNumber: string | null; dueAt: string; minutes: number; stage: OverstayStage;
  waiting: boolean; nextGuest: string | null; roomNeeded: boolean; managerNeeded: boolean;
  decision: { action: OverstayAction; checkAgainAt: string | null; note: string; by: string; at: string } | null;
};
export type StayTimeFee = {
  decisionId: string; reservationId: string; reference: string; guestName: string | null; roomNumber: string | null; kind: StayTimeKind; requestedFor: string;
  amount: number; held: boolean; note: string | null; charged: boolean; stayStatus: string; waiveLimit: number;
};
export type StayTimeAttention = { overstays: Overstay[]; fees: StayTimeFee[] };
export const overstayStageLabel: Record<OverstayStage, string> = { past_checkout: "Past checkout", escalated: "Escalated to Manager", manager_needed: "Manager needed" };
/** What a Manager can record. None of these grants anything by itself: `next` says what still has to be done. */
export const overstayActions: Record<OverstayAction, { label: string; next: string }> = {
  more_time: { label: "Give more time", next: "Front Desk opens the booking and uses Late checkout, so the fee and the room are checked." },
  extend: { label: "Extend the stay", next: "Front Desk opens the booking and uses Extend stay." },
  guest_left: { label: "Guest has left", next: "Front Desk checks the guest out." },
  check_again: { label: "Check again later", next: "The alert stays on the list and comes back at this time." },
};

// Longer codes first: route handlers look for the first code contained in the database message.
export const STAY_TIME_ERRORS: Readonly<Record<string, string>> = {
  INVALID_STAY_TIME_RULE: "Check the fee rule. Fill in every part of the fee, and only turn on billing when there is a fee.",
  INVALID_STAY_TIME_CLEANING: "Check the cleaning time. Set the general cleaning time first. A room type cannot have less than that.",
  INVALID_STAY_TIME_WAIVER: "Check the waiver. Choose an amount within the fee and who caused it.",
  INVALID_STAY_TIME_OVERSTAY: "Choose what to do. A check-again time must be within the next 12 hours.",
  INVALID_STAY_TIME_LIMITS: "Check the limits. Front Desk cannot have a higher limit than the Manager.",
  INVALID_STAY_TIME: "Enter a valid time.",
  STAY_TIME_FEE_UNAVAILABLE: "The fee for this is missing or turned off. Ask the Owner to check the fee catalog.",
  STAY_TIME_NOT_NEEDED: "This time is within normal hours, so no approval is needed.",
  STAY_TIME_NOT_CONFIRMED: "Early check-in is only for confirmed bookings that have not arrived.",
  STAY_TIME_NOT_IN_HOUSE: "Late checkout is only for guests who are checked in.",
  STAY_TIME_PASSED: "This time has already passed. Choose a later time, or extend the stay.",
  STAY_TIME_REASON_REQUIRED: "Enter a reason of at least 3 characters.",
  STAY_TIME_WAIVER_REASON_REQUIRED: "Enter why the fee should be waived.",
  STAY_TIME_AGREEMENT_REQUIRED: "Tell the guest the fee and record their answer first.",
  STAY_TIME_QUOTE_CHANGED: "The fee changed. Tell the guest the new amount before continuing.",
  STAY_TIME_ALREADY_CHARGED: "A fee for the earlier time is already on the bill. Ask a Manager to waive it, then try again.",
  STAY_TIME_OVERSTAY_CHANGED: "This guest has left or has a new checkout time. Refresh the list.",
  STAY_TIME_FEE_CHANGED: "This fee changed. Refresh the list and check the amount.",
  STAY_TIME_FEE_TOO_LATE: "The guest has already checked out, so this fee can no longer be added.",
  STAY_TIME_DELAY_UNAVAILABLE: "A delay can be recorded only after the approved time and before the normal check-in time.",
  STAY_TIME_OWNER_REQUIRED: "This is above the Manager limit. Only the Owner can approve it.",
  STAY_TIME_FORM_REQUIRED: "Open the booking and use Early check-in or Late checkout there.",
  EARLY_CHECKIN_ROOM_REQUIRED: "Assign a room first, so we can check it is ready.",
  EARLY_CHECKIN_ROOM_OCCUPIED: "Another guest has this room until that morning. Choose another room first.",
  EARLY_CHECKIN_NOT_SAFE: "The assigned room is not ready yet. Wait for Housekeeping, or assign a ready room.",
  LATE_CHECKOUT_CONFLICT: "Another guest needs this room, and there is not enough time to clean it.",
};
export const stayTimeError = (message: string) => Object.keys(STAY_TIME_ERRORS).find(code => message.includes(code));

export const stayTimeLabel = (kind: StayTimeKind) => kind === "early_check_in" ? "Early check-in" : "Late checkout";
export const stayTimeRole = (role: unknown) => role === "owner" ? "Owner" : role === "manager" ? "Manager" : "Front Desk";

/** "90" -> "1 hr 30 min" */
export function stayTimeLength(total: number) {
  const hours = Math.floor(total / 60), rest = total % 60;
  return [hours && `${hours} hr`, rest && `${rest} min`].filter(Boolean).join(" ") || "0 min";
}

/** "13:30" -> "1:30 PM". The value is already hotel time. */
export function clockLabel(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** The latest late checkout, or the earliest early check-in, that a limit allows. */
export function limitClock(kind: StayTimeKind, standard: string, limit: number) {
  const [hour, minute] = standard.split(":").map(Number);
  const total = hour * 60 + minute + (kind === "early_check_in" ? -limit : limit);
  return clockLabel(total < 0 ? "00:00" : total > 1439 ? "23:59" : `${Math.floor(total / 60)}:${total % 60}`);
}

export const feeOutcomeLabel: Record<FeeOutcome, string> = {
  not_set: "No fee rule set", not_due: "No fee", no_rate: "Fee could not be calculated", agreed: "Guest agreed", waived: "Fee waived", waiver_requested: "Waiver requested", declined: "Guest declined the fee",
};
