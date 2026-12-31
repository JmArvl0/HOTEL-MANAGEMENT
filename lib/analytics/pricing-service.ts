import { createHash } from "node:crypto";
import { readAllRows } from "@/lib/read-all-rows";
import { nightlyRates, parseFrozenRates, type RatePlan } from "@/lib/rate-plans";
import { shiftDate } from "./types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateDynamicRateRecommendations, DYNAMIC_PRICING_MODEL_VERSION, type BookingPaceEvent, type DynamicRateRecommendation } from "./dynamic-pricing";
import { coversNight } from "./events";
import { loadBookingRecords } from "./backtest-data";
import { readHotelEvents } from "./events-data";
import { learnFromPriceChanges, measurePriceChanges, PRICE_CHANGE_DAYS, type PriceChangeResult, type PriceLearning } from "./price-changes";
import { readApprovedRates } from "./rate-history";
import { getAnalyticsInputs } from "./data";
import { forecastOccupancy } from "./occupancy";
import { forecastRoomTypes, type RoomTypeNight } from "./room-type-occupancy";

export interface PricingRecommendationResult {
  generatedAt: string;
  modelRunId: string | null;
  modelVersion: string;
  recommendations: ReviewedRate[];
  roomPhotos?: Record<string, string>;
  outcomes: RateOutcome[];
  /** What approved raises and cuts brought, compared with similar nights. */
  learning: PriceLearning[];
  /** Booked and expected occupancy for each room type and night of the rate window. */
  roomTypeNights: RoomTypeNight[];
  confidence: { level: "medium" | "limited"; basis: string };
}

export type ReviewedRate = DynamicRateRecommendation & { reviewKey: string; pendingPlanId?: string | null };
export type RateOutcome = { id: string; date: string; roomType: string; proposedRate: number; status: RatePlan["status"]; recordedAverage: number | null; recordedNights: number;
  /** Rooms sold after approval against similar nights. Null when the night is still ahead or the rate never went live. */
  result: Pick<PriceChangeResult, "roomsAfter" | "usual"> | null };

type RoomTypeRow = {
  id: string;
  name: string;
  base_rate: number | string;
  photo_urls?: string[] | null;
  dynamic_rate_floor: number | string | null;
  dynamic_rate_ceiling: number | string | null;
};

export async function getPricingRecommendations(client: SupabaseClient): Promise<PricingRecommendationResult> {
  const now = new Date();
  const since = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();
  const [inputs, roomTypeResult, runResult, plans, confirmations, cancellations] = await Promise.all([
    getAnalyticsInputs(),
    client.from("room_types").select("id,name,base_rate,photo_urls,dynamic_rate_floor,dynamic_rate_ceiling").eq("active", true).order("name"),
    client.from("analytics_model_runs").select("id,generated_at").eq("model_type", "occupancy").eq("status", "completed").order("generated_at", { ascending: false }).limit(1).maybeSingle(),
    readAllRows<RatePlan>(() => client.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at").eq("status", "active")),
    readAllRows<{ reservation_id: string; verified_at: string }>(() => client.from("payments").select("id,reservation_id,verified_at")
      .eq("purpose", "reservation_deposit").gte("verified_at", since).not("reservation_id", "is", null)),
    readAllRows<{ entity_id: string; created_at: string }>(() => client.from("audit_logs").select("id,entity_id,created_at")
      .eq("entity_type", "reservation").in("action", ["cancel_reservation", "reservation_no_show"])
      .eq("before_data->>status", "confirmed").gte("created_at", since))
  ]);
  if (roomTypeResult.error) throw roomTypeResult.error;
  if (runResult.error) throw runResult.error;

  const roomTypes = (roomTypeResult.data ?? []) as RoomTypeRow[];
  const occupancy = forecastOccupancy({ reservations: inputs.reservations, rooms: inputs.rooms, today: inputs.today, pickupHistory: inputs.pickupHistory, eventPickup: inputs.eventPickup });
  const roomTypeNights = forecastRoomTypes({ forecast: occupancy, reservations: inputs.reservations, rooms: inputs.rooms });
  const events: BookingPaceEvent[] = [
    ...confirmations.map(row => ({ reservationId: row.reservation_id, at: row.verified_at, delta: 1 as const })),
    ...cancellations.map(row => ({ reservationId: row.entity_id, at: row.created_at, delta: -1 as const }))
  ];
  const { outcomes, learning, pending } = await loadRateOutcomes(client, inputs.today, roomTypes, inputs.rooms, plans);
  const recommendations = calculateDynamicRateRecommendations({
    softened: { raise: learning.some(entry => entry.direction === "raise" && entry.softened), cut: learning.some(entry => entry.direction === "cut" && entry.softened) },
    forecast: occupancy,
    reservations: inputs.reservations,
    roomTypeNights,
    events,
    roomTypes: roomTypes.map((roomType) => ({
      id: roomType.id,
      name: roomType.name,
      baseRate: roomType.base_rate,
      sellingRates: Object.fromEntries(nightlyRates(roomType.base_rate, plans.filter(plan => plan.room_type_id === roomType.id),
        inputs.today, shiftDate(occupancy.days.at(-1)?.date ?? inputs.today, 1)).map(night => [night.date, night.rate])),
      floorRate: roomType.dynamic_rate_floor,
      ceilingRate: roomType.dynamic_rate_ceiling,
    })),
    now: now.toISOString(),
  }).map(entry => ({
    ...entry,
    reviewKey: createHash("sha256").update(JSON.stringify([DYNAMIC_PRICING_MODEL_VERSION, entry])).digest("hex"),
    pendingPlanId: pending.get(`${entry.roomTypeId}:${entry.targetDate}`) ?? null,
  }));
  const bookedOnly = recommendations.filter(entry => entry.occupancyBasis === "fact").length;
  const limited = recommendations.filter(entry => entry.occupancyBasis === "prediction" && entry.confidence === "limited").length;
  return {
    generatedAt: new Date().toISOString(),
    modelRunId: runResult.data?.id ?? null,
    modelVersion: DYNAMIC_PRICING_MODEL_VERSION,
    recommendations,
    roomPhotos: Object.fromEntries(roomTypes.flatMap(room => room.photo_urls?.[0] ? [[room.id, room.photo_urls[0]]] : [])),
    outcomes,
    learning,
    roomTypeNights,
    confidence: {
      level: bookedOnly + limited > 0 ? "limited" : "medium",
      basis: bookedOnly + limited > 0
        ? `${bookedOnly} using booked occupancy only. ${limited} using an estimate with limited history.`
        : "Recommendations use saved pickup history.",
    },
  };
}

type StayRate = { room_type: string; nightly_rates: unknown; created_at: string };

async function loadRateOutcomes(client: SupabaseClient, today: string, roomTypes: RoomTypeRow[], rooms: readonly { type?: string | null; administratively_active?: boolean | null }[], activePlans: readonly RatePlan[]) {
  const plans = await readAllRows<RatePlan>(() => client.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at")
    .eq("created_from_analytics", true).gte("start_date", shiftDate(today, -PRICE_CHANGE_DAYS)));
  const approved = new Map((await readApprovedRates(client, plans)).map(rate => [rate.id, rate]));
  const recentFrom = shiftDate(today, -30);
  const closed = [...approved.values()].filter(rate => rate.start_date < today);
  const [stays, history, { events }] = await Promise.all([
    closed.some(rate => rate.start_date >= recentFrom) ? readAllRows<StayRate>(() =>
      client.from("reservations").select("id,room_type,nightly_rates,created_at").in("status", ["checked_in", "checked_out"])
        .gt("check_out", recentFrom).lt("check_in", today).not("nightly_rates", "is", null)) : [],
    closed.length ? loadBookingRecords(shiftDate(today, -PRICE_CHANGE_DAYS)) : null,
    closed.length ? readHotelEvents() : { events: [] }
  ]);
  const typeOf = new Map(history?.reservations.map(row => [row.id, row.room_type]));
  const roomCount = new Map(roomTypes.map(type => [type.name, rooms.filter(room => room.type === type.name && room.administratively_active !== false).length]));
  const analytics = new Set(plans.map(plan => plan.id));
  const results = history ? measurePriceChanges({
    rates: closed, otherPlans: activePlans.filter(plan => !analytics.has(plan.id)), roomTypes, rooms: roomCount, today,
    records: history.records.map(record => ({ ...record, room_type: typeOf.get(record.id) })),
    eventNights: night => events.some(event => event.confirmed && coversNight(event, night))
  }) : [];
  const resultOf = new Map(results.map(result => [result.id, result]));

  const outcomes = plans.filter(plan => plan.start_date >= recentFrom).sort((a, b) => b.start_date.localeCompare(a.start_date)).slice(0, 50).map((plan): RateOutcome => {
    const roomType = roomTypes.find(type => type.id === plan.room_type_id)?.name ?? "Inactive room type";
    const rate = approved.get(plan.id);
    const rates = rate && plan.start_date < today ? stays.flatMap(stay => stay.room_type === roomType && Date.parse(stay.created_at) >= Date.parse(rate.approvedAt)
      && (!rate.retiredAt || Date.parse(stay.created_at) < Date.parse(rate.retiredAt))
      ? parseFrozenRates(stay.nightly_rates).filter(night => night.date === plan.start_date).map(night => night.rate) : []) : [];
    const result = resultOf.get(plan.id);
    return { id: plan.id, date: plan.start_date, roomType, proposedRate: Number(plan.nightly_rate), status: plan.status,
      recordedAverage: rates.length ? rates.reduce((total, value) => total + value, 0) / rates.length : null, recordedNights: rates.length,
      result: result ? { roomsAfter: result.roomsAfter, usual: result.usual } : null };
  });
  // The outcomes list is capped at 50. Use every pending predictive plan for
  // calendar navigation, scoped to its actual room ID and hotel night.
  const pending = new Map<string, string>();
  for (const plan of plans) {
    if (plan.status === "pending") pending.set(`${plan.room_type_id}:${plan.start_date}`, plan.id);
  }
  return { outcomes, learning: learnFromPriceChanges(results), pending };
}
