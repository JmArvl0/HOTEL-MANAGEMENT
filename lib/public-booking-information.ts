import type { DepositPolicy } from "./booking";
import type { OperationalPolicy } from "./hotel-policy";

export type PublicBookingInformation = { deposit: DepositPolicy; operations: OperationalPolicy };
/** Display estimate only; the hold RPC freezes the authoritative amount. */
export function publicDepositEstimate(total: number, policy: DepositPolicy): number | null {
  if (!policy.enabled) return null;
  const cents = Math.round(total * 100);
  const required = policy.calculationType === "fixed" ? Math.round(policy.fixedAmount * 100) : Math.round(cents * policy.percentageBasisPoints / 10000);
  return Math.min(cents, Math.max(0, required)) / 100;
}
export function publicDepositLabel(deposit: DepositPolicy) {
  return deposit.calculationType === "percentage" ? `${deposit.percentageBasisPoints / 100}%` : new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(deposit.fixedAmount);
}
export function publicHotelTime(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1, hour, minute)));
}
export function publicCancellationSummary(policy: OperationalPolicy) {
  const full = policy.cancellationFullRefundDays, partial = policy.cancellationPartialRefundDays;
  const middle = partial < full ? `${partial}–${full - 1} days before check-in: ${policy.cancellationPartialRefundBasisPoints / 100}% of that deposit. ` : "";
  const none = partial > 0 ? `Fewer than ${Math.min(partial, full)} days: no deposit refund. ` : "";
  return `Cancel ${full} or more calendar days before check-in: 100% refund of the verified deposit paid. ${middle}${none}Days use ${policy.hotelTimezone}.`;
}

const addCalendarDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const calendarDateLabel = (date: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

export type RoomPriceTerms = { taxes: string | null; cancellation: string | null };
/** Room-card wording. Displayed rates are inclusive: the card total becomes the reservation and
 *  invoice total, and receipts split VAT and service charge out of it.
 *  Cancellation counts whole calendar days in the hotel timezone, like cancel_reservation, so a
 *  tier lasts through the end of its last day. `today` is the hotel's current date. */
export function roomPriceTerms(policy: OperationalPolicy, checkIn: string | undefined, today: string): RoomPriceTerms {
  const tax = policy.vatRateBp > 0, service = policy.serviceChargeBp > 0;
  const taxes = tax && service ? "Taxes and service charge included" : tax ? "Taxes included" : service ? "Service charge included" : null;
  if (!checkIn) return { taxes, cancellation: null };
  const lastFullDay = addCalendarDays(checkIn, -policy.cancellationFullRefundDays);
  const lastPartialDay = addCalendarDays(checkIn, -policy.cancellationPartialRefundDays);
  const percent = policy.cancellationPartialRefundBasisPoints / 100;
  const cancellation = today <= lastFullDay ? `Free cancellation until ${calendarDateLabel(lastFullDay)}, 11:59 PM`
    : today <= lastPartialDay && percent > 0 ? `${percent}% deposit refund if you cancel by ${calendarDateLabel(lastPartialDay)}, 11:59 PM`
    : "Non-refundable deposit";
  return { taxes, cancellation };
}
