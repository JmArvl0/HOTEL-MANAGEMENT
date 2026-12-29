import { guardCatalog, adminGuardFailed, adminRpcFailure } from "@/lib/admin-route";
import { getBookingTimezone, hotelToday } from "@/lib/booking";
import { validationBody } from "@/lib/errors";
import { canProposePromoCode } from "@/lib/permissions";
import { promoCodeProposal, type PromoCode } from "@/lib/promo-codes";
import { readAllRows } from "@/lib/read-all-rows";
import { logServerError, publicJson } from "@/lib/server-errors";

const columns = "id,code,discount_type,discount_value,book_from,book_to,stay_from,stay_to,room_type_ids,min_nights,min_room_amount,max_uses,max_uses_per_guest,status,reason,decision_reason,decided_at,created_at";

/** Every promo code with its live use count and the discount given, newest first. */
export async function GET() {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  try {
    const [codes, usage, roomTypes, today] = await Promise.all([
      readAllRows(() => c.client.from("promo_codes").select(columns).order("created_at", { ascending: false })),
      c.client.rpc("promo_code_usage"),
      c.client.from("room_types").select("id,name,active,base_rate,photo_urls").is("archived_at", null).order("name"),
      getBookingTimezone().then(hotelToday),
    ]);
    if (usage.error) throw usage.error;
    if (roomTypes.error) throw roomTypes.error;
    const used = new Map((usage.data as { promo_code_id: string; uses: number; discount_given: number }[]).map(row => [row.promo_code_id, row]));
    const data = (codes as unknown as PromoCode[]).map(promo => ({
      ...promo, uses: Number(used.get(promo.id)?.uses ?? 0), discount_given: Number(used.get(promo.id)?.discount_given ?? 0),
    }));
    return publicJson({ data, roomTypes: roomTypes.data.map(({ photo_urls, ...room }) => ({ ...room, cover: photo_urls?.[0] ?? null })), today });
  } catch (error) {
    logServerError("catalog.promo-codes", error);
    return publicJson({ error: "Unable to load promo codes." }, { status: 500 });
  }
}

/** Manager proposes. The code does nothing until Owner or Admin approves it. */
export async function POST(request: Request) {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  if (!canProposePromoCode(c.role)) return publicJson({ error: "Only a Manager creates promo codes. Owner and Admin review them." }, { status: 403 });
  const p = promoCodeProposal.safeParse(await request.json().catch(() => null));
  if (!p.success) return publicJson(validationBody(p.error), { status: 400 });
  const v = p.data;
  const { data, error } = await c.client.rpc("manager_propose_promo_code", {
    p_code: v.code, p_discount_type: v.discountType, p_discount_value: v.discountValue,
    p_book_from: v.bookFrom, p_book_to: v.bookTo, p_stay_from: v.stayFrom, p_stay_to: v.stayTo,
    p_room_type_ids: v.roomTypeIds.length ? v.roomTypeIds : null,
    p_min_nights: v.minNights, p_min_room_amount: v.minRoomAmount,
    p_max_uses: v.maxUses, p_max_uses_per_guest: v.maxUsesPerGuest,
    p_reason: v.reason, p_actor_user_id: c.actorId,
  });
  if (error) return adminRpcFailure(error, "Unable to submit the promo code.");
  return publicJson({ data }, { status: 201 });
}
