/**
 * Promo code wording and display rules shared by the guest and staff screens.
 *
 * Client-safe: no Supabase import. The database decides whether a code works and how much
 * it takes off (`promo_code_check`). Nothing here prices a charge.
 */
import { z } from "zod";
import { calendarDate, integerInput, pesoAmount } from "@/lib/input-validation";
import { formatPeso, formatStayDate } from "@/lib/format";

export type PromoCodeStatus = "pending" | "active" | "rejected" | "retired";
export type PromoTerms = {
  discount_type: "percent" | "fixed"; discount_value: number | string;
  book_from: string; book_to: string; stay_from: string; stay_to: string;
  room_type_ids: string[] | null; min_nights: number | null; min_room_amount: number | string | null;
  max_uses: number | null; max_uses_per_guest: number | null;
};
export type PromoCode = PromoTerms & {
  id: string; code: string; status: PromoCodeStatus; reason: string; decision_reason: string | null;
  created_at: string; decided_at?: string | null; uses: number; discount_given: number;
};
/** What the guest screen knows about a code the server accepted. */
export type AppliedPromo = { code: string; offer: string; discount: number;
  /** The room the saving is on, when several rooms are booked together. */
  position?: number };

export const promoCodeInput = z.string().trim().toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,19}$/, "Use 3 to 20 letters, numbers or hyphens.");

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(value => value === "" || value === undefined ? null : value, schema.nullable());
export const promoCodeProposal = z.object({
  code: promoCodeInput,
  discountType: z.enum(["percent", "fixed"]),
  discountValue: pesoAmount(0.01, 10_000_000),
  bookFrom: calendarDate, bookTo: calendarDate, stayFrom: calendarDate, stayTo: calendarDate,
  /** Empty means every room type. */
  roomTypeIds: z.array(z.string().uuid()).max(100),
  minNights: optional(integerInput(1, 365)),
  minRoomAmount: optional(pesoAmount(0.01, 10_000_000)),
  maxUses: optional(integerInput(1, 1_000_000)),
  maxUsesPerGuest: optional(integerInput(1, 1000)),
  reason: z.string().trim().min(3).max(500),
}).superRefine((value, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (value.discountType === "percent" && (value.discountValue < 1 || value.discountValue > 99)) issue("discountValue", "Use a percentage from 1 to 99.");
  if (value.bookTo < value.bookFrom) issue("bookTo", "Choose a last day on or after the first day.");
  if (value.stayTo < value.stayFrom) issue("stayTo", "Choose a last night on or after the first night.");
});

const REASONS: Record<string, (detail?: string | number) => string> = {
  PROMO_UNKNOWN: () => "We can't find this code. Check the spelling and try again.",
  PROMO_ENDED: () => "This code has ended.",
  PROMO_NOT_STARTED: detail => detail ? `You can use this code from ${formatStayDate(String(detail))}.` : "This code can't be used yet.",
  PROMO_ROOM_TYPE: () => "This code doesn't work for this room type.",
  PROMO_STAY_DATES: () => "This code doesn't work for your stay dates.",
  PROMO_MIN_NIGHTS: detail => detail ? `Stay at least ${detail} nights to use this code.` : "Your stay is too short for this code.",
  PROMO_MIN_AMOUNT: detail => detail ? `Your room charge must be at least ${formatPeso(detail)} to use this code.` : "Your room charge is too low for this code.",
  PROMO_TOO_LARGE: () => "Your room charge is too low for this code.",
  PROMO_ALREADY_USED: () => "You've already used this code.",
  PROMO_USED_UP: () => "This code has been fully used.",
};
export const promoReason = (error: string) => Object.keys(REASONS).find(reason => error.includes(reason));
export const promoReasonMessage = (reason: string, detail?: string | number) =>
  (REASONS[reason] ?? (() => "This code can't be used for this booking."))(detail);

export const promoOffer = (type: unknown, value: unknown) =>
  type === "percent" ? `${Number(value)}% off` : `${formatPeso(Number(value))} off`;

/** The frozen discount on a hold or reservation row. Null when the booking has no code. */
export function bookedPromo(row: object): AppliedPromo | null {
  const { promo_snapshot, discount_amount } = row as { promo_snapshot?: unknown; discount_amount?: unknown };
  const terms = promo_snapshot as { code?: unknown; discountType?: unknown; discountValue?: unknown } | null | undefined;
  const discount = Number(discount_amount);
  return terms && typeof terms.code === "string" && discount > 0
    ? { code: terms.code, offer: promoOffer(terms.discountType, terms.discountValue), discount } : null;
}

/** The gross room charge and the discount, as price lines. Empty without a code. */
export const promoLines = (promo: AppliedPromo | null, roomCharge: number) =>
  promo ? [{ label: "Room charge", amount: roomCharge }, { label: `Promo ${promo.code}`, amount: -promo.discount }] : [];

const range = (from: string, to: string) => from === to ? `on ${formatStayDate(from)}` : `from ${formatStayDate(from)} to ${formatStayDate(to)}`;
/** One plain sentence that says what a code does. Used as the live summary and in the list. */
export function promoSentence(terms: PromoTerms, roomTypes: readonly { id: string; name: string }[]) {
  const names = terms.room_type_ids?.map(id => roomTypes.find(type => type.id === id)?.name ?? "a removed room type");
  const rooms = names?.length ? names.join(", ") : "all room types";
  const minimum = [
    terms.min_nights && terms.min_nights > 1 ? `at least ${terms.min_nights} nights` : "",
    terms.min_room_amount ? `a room charge of ${formatPeso(terms.min_room_amount)} or more` : "",
  ].filter(Boolean).join(" and ");
  const limits = [
    terms.max_uses ? `${terms.max_uses} ${terms.max_uses === 1 ? "use" : "uses"} in total` : "No total limit",
    terms.max_uses_per_guest ? `${terms.max_uses_per_guest} per guest` : "no limit per guest",
  ].join(", ");
  return `${promoOffer(terms.discount_type, terms.discount_value)} the room charge for ${rooms}. `
    + `Book ${range(terms.book_from, terms.book_to)} and stay ${range(terms.stay_from, terms.stay_to)}. `
    + (minimum ? `Needs ${minimum}. ` : "") + `${limits}.`;
}

const span = (from: string, to: string) => !from || !to ? "Add dates" : from === to ? formatStayDate(from) : `${formatStayDate(from)} to ${formatStayDate(to)}`;
export const promoRooms = (terms: Pick<PromoTerms, "room_type_ids">, roomTypes: readonly { id: string; name: string }[]) =>
  terms.room_type_ids === null ? "All room types"
    : terms.room_type_ids.map(id => roomTypes.find(type => type.id === id)?.name ?? "A removed room type").join(", ") || "Choose room types";
/** The same terms as short rows, for the live preview and the approval dialog. */
export function promoRows(terms: PromoTerms): [label: string, value: string][] {
  const needs = [
    terms.min_nights && terms.min_nights > 1 ? `${terms.min_nights} nights or more` : "",
    terms.min_room_amount ? `${formatPeso(terms.min_room_amount)} room charge or more` : "",
  ].filter(Boolean).join(", ");
  return [
    ["Book", span(terms.book_from, terms.book_to)],
    ["Stay", span(terms.stay_from, terms.stay_to)],
    ...(needs ? [["Needs", needs] as [string, string]] : []),
    ["Uses", `${terms.max_uses ? `${terms.max_uses} in total` : "No total limit"}, ${terms.max_uses_per_guest ? `${terms.max_uses_per_guest} per guest` : "no limit per guest"}`],
  ];
}

/** The status people see, including states that follow from dates and uses. */
export function promoState(promo: Pick<PromoCode, "status" | "book_from" | "book_to" | "stay_to" | "max_uses" | "uses">, today: string) {
  if (promo.status === "pending") return { label: "Waiting for approval", tone: "pending" };
  if (promo.status === "rejected") return { label: "Rejected", tone: "rejected" };
  if (promo.status === "retired") return { label: "Stopped", tone: "not_active" };
  if (promo.book_to < today || promo.stay_to < today) return { label: "Ended", tone: "not_active" };
  if (promo.max_uses && promo.uses >= promo.max_uses) return { label: "Used up", tone: "not_active" };
  return promo.book_from > today ? { label: "Scheduled", tone: "active" } : { label: "Active", tone: "active" };
}
