/**
 * Stay rules: the TS mirror of `stay_rule_arrival` and `stay_rule_check`, plus the wording.
 *
 * Client-safe: no Supabase import. The database decides whether a stay is allowed when a hold
 * or a guest date change is made. This mirror only lets the calendar and search say so earlier.
 *
 * Both kinds look at the ARRIVAL date. When several active rules match, the strictest wins:
 * closed to arrival first, then the longest minimum stay.
 */
import { z } from "zod";
import { daysFallInRange, daysLabel, EVERY_DAY, isoDayBit } from "@/lib/days-of-week";
import { formatStayDate } from "@/lib/format";
import { calendarDate, integerInput } from "@/lib/input-validation";

export type StayRuleKind = "min_stay" | "closed_to_arrival";
export type StayRuleTerms = {
  kind: StayRuleKind; start_date: string; end_date: string; days_of_week: number;
  /** Null means every room type. */
  room_type_ids: string[] | null; min_nights: number | null;
};
export type StayRule = StayRuleTerms & {
  id: string; status: "pending" | "active" | "rejected" | "retired";
  reason: string; decision_reason: string | null; created_at: string; decided_at?: string | null;
};
/** Why a stay is not allowed. */
export type StayBlock = { reason: "STAY_CLOSED_TO_ARRIVAL"; date: string } | { reason: "STAY_MIN_NIGHTS"; minimum: number };

/** What the rules say about arriving on one date. Pass only ACTIVE rules. */
export function arrivalTerms(rules: readonly StayRuleTerms[], roomTypeId: string, arrival: string) {
  const matching = rules.filter(rule => rule.start_date <= arrival && rule.end_date >= arrival
    && (rule.days_of_week & isoDayBit(arrival)) !== 0
    && (!rule.room_type_ids || rule.room_type_ids.includes(roomTypeId)));
  return {
    closed: matching.some(rule => rule.kind === "closed_to_arrival"),
    minNights: Math.max(1, ...matching.map(rule => Number(rule.min_nights ?? 1))),
  };
}

type Stay = { checkIn: string; checkOut: string };
const nightsOf = ({ checkIn, checkOut }: Stay) => Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86400000);

export function stayBlock(rules: readonly StayRuleTerms[], roomTypeId: string, stay: Stay): StayBlock | null {
  const { closed, minNights } = arrivalTerms(rules, roomTypeId, stay.checkIn);
  if (closed) return { reason: "STAY_CLOSED_TO_ARRIVAL", date: stay.checkIn };
  return minNights > nightsOf(stay) ? { reason: "STAY_MIN_NIGHTS", minimum: minNights } : null;
}

/**
 * The same question for a guest who changes a booking. Mirrors `stay_rule_enforce_change`: the
 * agreed arrival stays agreed, so with the same arrival and room type only a shorter stay is
 * checked, against the minimum.
 */
export function stayChangeBlock(rules: readonly StayRuleTerms[], booked: Stay & { roomType: string }, next: Stay & { roomType: string; roomTypeId: string }): StayBlock | null {
  if (next.checkIn === booked.checkIn && next.checkOut === booked.checkOut) return null;
  if (next.checkIn !== booked.checkIn || next.roomType !== booked.roomType) return stayBlock(rules, next.roomTypeId, next);
  if (next.checkOut > booked.checkOut) return null;
  return stayBlock(rules.filter(rule => rule.kind === "min_stay"), next.roomTypeId, next);
}

/** Free and allowed by the stay rules: a guest can book this room type online for the searched dates. */
export const isBookable = (room: { availableUnits: number; stayBlock?: StayBlock }) => room.availableUnits > 0 && !room.stayBlock;

const shortDate = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
export const stayBlockMessage = (block: StayBlock) => block.reason === "STAY_MIN_NIGHTS"
  ? `Needs at least ${block.minimum} nights for these dates.`
  : `No check-in on ${shortDate.format(new Date(`${block.date}T00:00:00Z`))}.`;

/** Reads the reason the database raised, such as `STAY_MIN_NIGHTS:2`. */
export function stayBlockFromError(message: string): StayBlock | null {
  const minimum = message.match(/STAY_MIN_NIGHTS:(\d{1,3})/);
  if (minimum) return { reason: "STAY_MIN_NIGHTS", minimum: Number(minimum[1]) };
  const closed = message.match(/STAY_CLOSED_TO_ARRIVAL:(\d{4}-\d{2}-\d{2})/);
  return closed ? { reason: "STAY_CLOSED_TO_ARRIVAL", date: closed[1] } : null;
}

export const MAX_MIN_NIGHTS = 30;
export const stayRuleProposal = z.object({
  kind: z.enum(["min_stay", "closed_to_arrival"]),
  startDate: calendarDate, endDate: calendarDate,
  daysOfWeek: integerInput(1, EVERY_DAY),
  /** Empty means every room type. */
  roomTypeIds: z.array(z.string().uuid()).max(100),
  minNights: z.preprocess(value => value === "" || value === undefined ? null : value, integerInput(2, MAX_MIN_NIGHTS).nullable()),
  reason: z.string().trim().min(3).max(500),
}).superRefine((value, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (value.kind === "min_stay" && value.minNights === null) issue("minNights", "Enter the minimum nights, from 2 to 30.");
  if (value.endDate < value.startDate) issue("endDate", "Choose a last arrival date on or after the first one.");
  else if (Date.parse(value.endDate) - Date.parse(value.startDate) > 730 * 86400000) issue("endDate", "Use a range of up to two years.");
  else if (!daysFallInRange(value.startDate, value.endDate, value.daysOfWeek)) issue("daysOfWeek", "None of these days fall inside the dates.");
});

const dateRange = ({ start_date, end_date }: { start_date: string; end_date: string }) =>
  start_date === end_date ? formatStayDate(start_date) : `${formatStayDate(start_date)} to ${formatStayDate(end_date)}`;
type RuleLabel = Pick<StayRuleTerms, "kind" | "min_nights" | "start_date" | "end_date">;
export const stayRuleTitle = (rule: Pick<RuleLabel, "kind" | "min_nights">) => rule.kind === "min_stay" ? `Minimum ${rule.min_nights} nights` : "No check-in";
/** Tells rules apart in buttons and messages. */
export const stayRuleName = (rule: RuleLabel) => `${stayRuleTitle(rule)}, ${dateRange(rule)}`;

/** One plain sentence that says what a rule does. Used as the live summary and in the list. */
export function stayRuleSentence(terms: StayRuleTerms, roomTypes: readonly { id: string; name: string }[]) {
  const names = terms.room_type_ids?.map(id => roomTypes.find(type => type.id === id)?.name ?? "a removed room type");
  const rooms = names?.length ? names.join(", ") : "all rooms";
  const dates = dateRange(terms);
  const days = terms.days_of_week === EVERY_DAY ? "" : ` (${daysLabel(terms.days_of_week)} only)`;
  return terms.kind === "min_stay"
    ? `Guests arriving ${dates}${days} must stay at least ${terms.min_nights} nights, ${rooms}.`
    : `No check-in ${dates}${days}, ${rooms}. Guests already staying can stay through.`;
}

/** The status people see, including states that follow from the dates. */
export function stayRuleState(rule: Pick<StayRule, "status" | "start_date" | "end_date">, today: string) {
  if (rule.status === "pending") return { label: "Waiting for approval", tone: "pending" };
  if (rule.status === "rejected") return { label: "Rejected", tone: "rejected" };
  if (rule.status === "retired") return { label: "Stopped", tone: "not_active" };
  if (rule.end_date < today) return { label: "Ended", tone: "not_active" };
  return rule.start_date > today ? { label: "Scheduled", tone: "active" } : { label: "Active", tone: "active" };
}
