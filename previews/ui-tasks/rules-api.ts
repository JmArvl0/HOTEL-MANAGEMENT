/** Promo codes and stay rules kept in memory, so creating and approving can be tried. The app's database enforces far more than this. */
import { nightlyRates, stayTotal } from "@/lib/rate-plans";
import { promoCodeProposal, promoOffer, promoReasonMessage, type PromoCode } from "@/lib/promo-codes";
import { stayRuleProposal, type StayRule } from "@/lib/stay-rules";
import * as hotel from "./sample";

type Body = Record<string, unknown>;
type Answer = { body: unknown; status?: number };
const promos: PromoCode[] = [...hotel.promoCodes], stays: StayRule[] = [...hotel.stayRules];
const lists: Record<string, (PromoCode | StayRule)[]> = { "promo-codes": promos, "stay-rules": stays };
const DECISIONS = { approve: "active", reject: "rejected" } as const;
const refused = (error: string, status = 400): Answer => ({ body: { error }, status });

export const activeStayRules = () => stays.filter(rule => rule.status === "active");

function create(kind: string, input: Body): Answer {
  const fresh = { id: `new-${lists[kind].length}`, status: "pending" as const, decision_reason: null, created_at: new Date().toISOString() };
  const roomTypes = (ids: string[]) => ids.length ? ids : null;
  // Sample room types have short ids, so the real schema is asked without them.
  const ids = (input.roomTypeIds as string[] | undefined) ?? [];
  if (kind === "promo-codes") {
    const parsed = promoCodeProposal.safeParse({ ...input, roomTypeIds: [] });
    if (!parsed.success) return refused(parsed.error.issues[0].message);
    const v = parsed.data;
    if (promos.some(promo => promo.code === v.code && ["pending", "active"].includes(promo.status))) return refused("This code is already in use.", 409);
    promos.unshift({ ...fresh, code: v.code, discount_type: v.discountType, discount_value: v.discountValue, book_from: v.bookFrom, book_to: v.bookTo, stay_from: v.stayFrom, stay_to: v.stayTo,
      room_type_ids: roomTypes(ids), min_nights: v.minNights, min_room_amount: v.minRoomAmount, max_uses: v.maxUses, max_uses_per_guest: v.maxUsesPerGuest, reason: v.reason, uses: 0, discount_given: 0 });
  } else {
    const parsed = stayRuleProposal.safeParse({ ...input, roomTypeIds: [] });
    if (!parsed.success) return refused(parsed.error.issues[0].message);
    const v = parsed.data;
    stays.unshift({ ...fresh, kind: v.kind, start_date: v.startDate, end_date: v.endDate, days_of_week: v.daysOfWeek, room_type_ids: roomTypes(ids),
      min_nights: v.kind === "min_stay" ? v.minNights : null, reason: v.reason });
  }
  return { body: { data: fresh.id }, status: 201 };
}

function checkPromo({ code, roomType, checkIn, checkOut }: Body): Answer {
  const refuse = (reason: string, detail?: string | number): Answer => ({ body: { error: promoReasonMessage(reason, detail), code: reason, detail }, status: 409 });
  const promo = promos.find(entry => entry.code === code && entry.status === "active");
  const type = hotel.roomTypes.find(entry => entry.name === roomType);
  if (!promo || !type) return refuse("PROMO_UNKNOWN");
  const nights = nightlyRates(type.base_rate, hotel.ratePlans.filter(plan => plan.room_type_id === type.id), String(checkIn), String(checkOut));
  if (promo.min_nights && nights.length < promo.min_nights) return refuse("PROMO_MIN_NIGHTS", promo.min_nights);
  const value = Number(promo.discount_value), total = stayTotal(nights);
  return { body: { data: { code: promo.code, offer: promoOffer(promo.discount_type, value), discount: promo.discount_type === "percent" ? Math.round(total * value) / 100 : value } } };
}

/** Null when the address has nothing to do with promo codes or stay rules. `input` is null for a read. */
export function answerRules(path: string, input: Body | null): Answer | null {
  if (path === "/api/booking/promo-code" && input) return checkPromo(input);
  const [, kind, id, action] = path.match(/^\/api\/catalog\/(promo-codes|stay-rules)(?:\/([^/]+)\/(review|retire))?$/) ?? [];
  if (!kind) return null;
  if (!input) return { body: { data: lists[kind], roomTypes: hotel.roomTypes.map(({ id, name }) => ({ id, name })), today: hotel.today } };
  if (!id) return create(kind, input);
  const item = lists[kind].find(entry => entry.id === id);
  if (!item) return refused("Not found.", 404);
  item.status = action === "retire" ? "retired" : DECISIONS[input.decision as keyof typeof DECISIONS];
  item.decision_reason = String(input.reason);
  return { body: { data: { id, status: item.status } } };
}
