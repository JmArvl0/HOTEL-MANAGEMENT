import { isoDayBit } from "@/lib/days-of-week";
import { shiftDate } from "@/lib/analytics/types";
import { isCalendarDate } from "@/lib/input-validation";
import { formatPeso, formatStayDate, toCentavos as cents } from "@/lib/format";
import { nightlyRates, stayTotal, type RatePlan } from "@/lib/rate-plans";
import { stayBlock, stayBlockMessage, type StayRule } from "@/lib/stay-rules";
import { type PromoTerms, type PromoCode } from "@/lib/promo-codes";

export type PreviewRoom = { id: string; name: string; active?: boolean; base_rate?: number | string; cover?: string | null };
type StaySample = { booking: string; checkIn: string; checkOut: string; previousUses: number };
type PreviewItem = PromoCode | StayRule;

/** Mirrors the promo RPC's numeric rounding for a non-binding example only. */
export function exampleDiscount(terms: Pick<PromoTerms, "discount_type" | "discount_value">, gross: number) {
  const amount = cents(terms.discount_value);
  return (terms.discount_type === "percent" ? Math.round(cents(gross) * amount / 10000) : amount) / 100;
}

export function sampleStay(item: PreviewItem, today: string): StaySample {
  const booking = "code" in item && item.book_from > today ? item.book_from : today;
  const first = "code" in item ? item.stay_from : item.start_date;
  let checkIn = first > booking ? first : booking;
  if (!("code" in item)) {
    for (let i = 0; i < 7 && checkIn < item.end_date && !(item.days_of_week & isoDayBit(checkIn)); i++) checkIn = shiftDate(checkIn, 1);
  }
  const nights = "code" in item ? Math.max(item.min_nights ?? 1, checkIn < item.stay_to ? 2 : 1) : 1;
  return { booking, checkIn, checkOut: shiftDate(checkIn, nights), previousUses: 0 };
}

function exclusion(promo: PromoCode, roomId: string, stay: StaySample, nights: number, gross: number, discount: number) {
  if (stay.booking < promo.book_from || stay.booking > promo.book_to) return "Outside the booking window.";
  if (promo.room_type_ids && !promo.room_type_ids.includes(roomId)) return "This room type is excluded.";
  if (stay.checkIn < promo.stay_from || shiftDate(stay.checkOut, -1) > promo.stay_to) return "Every night must fall within the stay window.";
  if (promo.min_nights && nights < promo.min_nights) return `Stay at least ${promo.min_nights} nights.`;
  if (promo.min_room_amount && gross < Number(promo.min_room_amount)) return `The room charge must reach ${formatPeso(promo.min_room_amount)}.`;
  if (discount <= 0 || discount >= gross) return "The room charge is too low for this offer.";
  if (promo.max_uses_per_guest && stay.previousUses >= promo.max_uses_per_guest) return "This account has reached its limit.";
  if (promo.max_uses && promo.uses >= promo.max_uses) return "All uses have been claimed.";
  return "";
}

/** Check only online terms. No holds, guest identities or booking mutations. */
export function estimateStay(item: PreviewItem, room: PreviewRoom, today: string, stay: StaySample, rules: StayRule[], plans: RatePlan[], preview: boolean) {
  const { booking, checkIn, checkOut } = stay;
  if (![booking, checkIn, checkOut].every(isCalendarDate) || booking < today || booking > checkIn || checkIn >= checkOut)
    return { error: "Choose a valid booking day, check-in and later check-out." } as const;
  if (Date.parse(checkOut) - Date.parse(checkIn) > 365 * 86400000)
    return { error: "Test up to 365 nights." } as const;
  if (!room.active || room.base_rate == null || !Number.isFinite(Number(room.base_rate))) return { error: "No published rate for this room." } as const;
  const rates = nightlyRates(room.base_rate, plans, checkIn, checkOut);
  const gross = stayTotal(rates);
  const selected = item.status === "pending" && preview;
  const activeRules = rules.filter(rule => rule.status === "active");
  if (selected && !("code" in item)) activeRules.push(item);
  const block = stayBlock(activeRules, room.id, stay);
  const discount = "code" in item ? exampleDiscount(item, gross) : 0;
  const unavailable = item.status !== "active" && !selected;
  const reason = block ? stayBlockMessage(block) + (block.reason === "STAY_MIN_NIGHTS"
    ? " Check out on " + formatStayDate(shiftDate(checkIn, block.minimum)) + " or later." : " Guests can stay through that date.")
    : unavailable ? item.status === "pending" ? "Pending approval." : "This offer or rule is inactive."
    : "code" in item ? exclusion(item, room.id, stay, rates.length, gross, discount)
    : checkIn < item.start_date || checkIn > item.end_date || !(item.days_of_week & isoDayBit(checkIn)) || item.room_type_ids && !item.room_type_ids.includes(room.id)
      ? "This rule does not apply to this arrival." : "";
  const applied = reason ? 0 : discount;
  return { gross, rates, reason, applied, blocked: !!block, total: (cents(gross) - cents(applied)) / 100 };
}
