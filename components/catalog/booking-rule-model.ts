import { daysLabel, isoDayBit } from "@/lib/days-of-week";
import { formatStayDate } from "@/lib/format";
import { promoOffer, promoRooms, promoState, type PromoCode } from "@/lib/promo-codes";
import { stayRuleName, stayRuleState, stayRuleTitle, type StayRule } from "@/lib/stay-rules";

export type Item = PromoCode | StayRule;
export type RuleList = { data: Item[]; roomTypes: { id: string; name: string }[]; today: string };
export type RuleRow = ReturnType<typeof describeRule>;
export type Basis = "booking" | "stay";

const short = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "short", day: "numeric" });
export function dateSpan(from: string, to: string) {
  if (from === to) return formatStayDate(from);
  const start = from.slice(0, 4) === to.slice(0, 4) ? short.format(new Date(from)) : formatStayDate(from);
  return start + " – " + formatStayDate(to);
}

/** Use the hotel date supplied with this particular catalog response. */
export function describeRule(item: Item, { roomTypes, today }: RuleList) {
  const promo = "code" in item;
  const state = promo ? promoState(item, today) : stayRuleState(item, today);
  const group = item.status === "pending" ? "pending" : state.tone !== "active" ? "ended"
    : state.label === "Scheduled" ? "scheduled" : "active";
  const heading = promo ? item.code : stayRuleTitle(item);
  const name = promo ? item.code : stayRuleName(item);
  const period = promo ? dateSpan(item.book_from, item.book_to) : dateSpan(item.start_date, item.end_date);
  const offer = promo ? promoOffer(item.discount_type, item.discount_value) : "";
  const rooms = promoRooms(item, roomTypes);
  const conditions = promo ? dateSpan(item.stay_from, item.stay_to) : daysLabel(item.days_of_week);
  // Both review RPCs reject approval after the final eligible hotel day.
  const lapsed = item.status === "pending" && (promo ? item.book_to < today || item.stay_to < today : item.end_date < today);
  const search = [heading, period, rooms, offer, conditions, state.label, item.reason, item.decision_reason].join(" ").toLowerCase();
  return { item, name, heading, group, rooms, period, offer, conditions, search, lapsed, label: group === "pending" ? "Pending" : state.label };
}

export function includesNight(item: Item, date: string, basis: Basis) {
  if (item.status !== "active" && item.status !== "pending") return false;
  if ("code" in item) return basis === "booking"
    ? item.book_from <= date && date <= item.book_to
    : item.stay_from <= date && date <= item.stay_to;
  return item.start_date <= date && date <= item.end_date && !!(item.days_of_week & isoDayBit(date));
}
