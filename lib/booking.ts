import { validationMessage } from "@/lib/errors";
import { calendarDate, isCalendarDate, integerInput, phoneInput, localTimePattern } from "@/lib/input-validation";
import { z } from "zod";
import { fleetOptionsSchema, validateFleetVehiclePreference } from "@/lib/fleet-pickup-input";
import { formatPeso } from "@/lib/format";
import { promoCodeInput } from "@/lib/promo-codes";
import { groupRoomsSchema } from "@/lib/group-booking";
import { supabase } from "@/lib/supabase";
import { readAllRows } from "@/lib/read-all-rows";
import { isBookable, stayBlock, type StayBlock } from "@/lib/stay-rules";
import { getActiveStayRules } from "@/lib/stay-rules-server";
import { nightlyRates, stayTotal, uniformRate, fromRate, type RatePlan } from "@/lib/rate-plans";

export const BLOCKING_RESERVATION_STATUSES = ["pending", "confirmed", "checked_in"] as const;
export const HOLD_MINUTES = 15;

export type DepositPolicy = {
  enabled: boolean;
  calculationType: "percentage" | "fixed";
  percentageBasisPoints: number;
  fixedAmount: number;
  holdMinutes: number;
  remainingBalanceDue: string;
};

export const DEFAULT_DEPOSIT_POLICY: DepositPolicy = {
  enabled: true,
  calculationType: "percentage",
  percentageBasisPoints: 3000,
  fixedAmount: 0,
  holdMinutes: HOLD_MINUTES,
  remainingBalanceDue: "At hotel / check-in according to hotel policy",
};

export const rangesOverlap = (existingCheckIn: string, existingCheckOut: string, requestedCheckIn: string, requestedCheckOut: string) =>
  existingCheckIn < requestedCheckOut && existingCheckOut > requestedCheckIn;
export const isBlockingReservationStatus = (status: string) =>
  (BLOCKING_RESERVATION_STATUSES as readonly string[]).includes(status);

export const hotelToday = (timeZone = "Asia/Manila") => {
  let zone = timeZone;
  try { Intl.DateTimeFormat("en-US", { timeZone: zone }); } catch { zone = "Asia/Manila"; }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
};
// Today + n days in hotel time, as YYYY-MM-DD (mirrors hotelToday's timezone rule).
export const hotelDateWithin = (days: number, zone?: string) => {
  return new Date(Date.parse(hotelToday(zone)) + days * 86400000).toISOString().slice(0, 10);
};

export async function getBookingTimezone() {
  if (!supabase) return "Asia/Manila";
  const { data } = await supabase.from("hotel_operational_policies").select("hotel_timezone").eq("key", "default").maybeSingle();
  return typeof data?.hotel_timezone === "string" ? data.hotel_timezone : "Asia/Manila";
}

export const searchSchemaFor = (today = hotelToday(), maxGuests = 8) => z.object({
  checkIn: calendarDate,
  checkOut: calendarDate,
  guests: integerInput(1, maxGuests),
}).superRefine((value, ctx) => {
  if (value.checkIn < today) ctx.addIssue({ code: "custom", path: ["checkIn"], message: "Check-in cannot be in the past." });
  if (Date.parse(value.checkIn) - Date.parse(today) > 730 * 86400000) ctx.addIssue({ code: "custom", path: ["checkIn"], message: "Choose a check-in within the next 730 days." });
  if (Date.parse(value.checkOut) - Date.parse(value.checkIn) > 365 * 86400000) ctx.addIssue({ code: "custom", path: ["checkOut"], message: "Choose a stay of up to 365 nights." });
  if (value.checkOut <= value.checkIn) ctx.addIssue({ code: "custom", path: ["checkOut"], message: "Check-out must be after check-in." });
});

export const searchSchema = z.lazy(() => searchSchemaFor());

// Historical transport_lines on existing reservations are still read (transportTotal below);
// new transfers are no longer sold at checkout — see the standalone Transportation Service.

// Transportation ride REQUESTED at checkout (operational only — no pricing, no folio). The
// preferences ride hold -> reservation as jsonb and are filed into transportation_requests
// by the reservation-confirmation trigger once the stay is confirmed. The
// client never supplies the hotel side of the route; the filer fills it.
export const transportationPreferencesSchema = z.object({
  serviceType: z.enum(["PICKUP", "DROPOFF", "ROUND_TRIP"]),
  pickupLocation: z.string().trim().min(5, "Enter the pickup location.").max(200).optional(),
  dropoffLocation: z.string().trim().min(5, "Enter the destination.").max(200).optional(),
  pickupDate: calendarDate,
  pickupTime: z.string().regex(localTimePattern, "Choose a valid pickup time."),
  returnLocation: z.string().trim().min(5, "Enter the departure destination.").max(200).optional(),
  returnDate: calendarDate.optional(),
  returnTime: z.string().regex(localTimePattern).optional(),
  passengerCount: integerInput(1, 20),
  specialInstructions: z.string().trim().max(500).optional(),
  fleetOptions: fleetOptionsSchema.optional(),
}).superRefine((value, ctx) => {
  validateFleetVehiclePreference(value.passengerCount, ctx, value.fleetOptions?.vehicleSeats, value.specialInstructions);
  if (value.serviceType === "PICKUP" && !value.pickupLocation)
    ctx.addIssue({ code: "custom", path: ["pickupLocation"], message: "Enter the pickup location." });
  if (value.serviceType === "DROPOFF" && !value.dropoffLocation)
    ctx.addIssue({ code: "custom", path: ["dropoffLocation"], message: "Enter the destination." });
  if (value.serviceType === "ROUND_TRIP") {
    if (!value.pickupLocation) ctx.addIssue({ code: "custom", path: ["pickupLocation"], message: "Enter the arrival pickup location." });
    if (!value.returnLocation) ctx.addIssue({ code: "custom", path: ["returnLocation"], message: "Enter the departure destination." });
    if (!value.returnDate) ctx.addIssue({ code: "custom", path: ["returnDate"], message: "Choose the return date." });
    if (!value.returnTime) ctx.addIssue({ code: "custom", path: ["returnTime"], message: "Choose the return time." });
    if (value.returnDate && value.returnTime && `${value.returnDate}T${value.returnTime}` <= `${value.pickupDate}T${value.pickupTime}`)
      ctx.addIssue({ code: "custom", path: ["returnDate"], message: "The return must follow the arrival pickup." });
  }
});

export type TransportationPreferencesInput = z.infer<typeof transportationPreferencesSchema>;

/** What every online booking asks for, however many rooms it covers. */
const bookingContactFields = {
  promoCode: promoCodeInput.optional(),
  holdToken: z.string().uuid().optional(),
  checkIn: calendarDate,
  checkOut: calendarDate,
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(200),
  mobile: phoneInput,
  address: z.string().trim().min(1, "Provide your home address.").max(300),
  nationality: z.string().trim().max(80).optional().default(""),
  expectedArrival: z.union([z.literal(""), z.string().trim().regex(localTimePattern, "Select a valid arrival time.")]).optional().default(""),
  // Values are validated against the live pre-arrival offering in the holds
  // route (Manager-linked inventory + service allowlist) — the enum here only
  // enforces shape so Manager-configured custom types are accepted.
  requestOptions: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
  specialRequests: z.string().trim().max(1000).optional().default(""),
  transportationPreferences: transportationPreferencesSchema.optional(),
};

function checkBookedRide(value: { firstName: string; lastName: string; checkIn: string; checkOut: string; transportationPreferences?: TransportationPreferencesInput }, ctx: z.RefinementCtx) {
  const ride = value.transportationPreferences;
  if (!ride) return;
  if (ride.fleetOptions && `${value.firstName} ${value.lastName}`.length > 120) {
    ctx.addIssue({ code: "custom", path: ["lastName"], message: "Use a passenger name of 120 characters or fewer." });
  }
  for (const key of ["pickupDate", "returnDate"] as const) {
    const date = ride[key];
    if (date && (date < value.checkIn || date > value.checkOut)) ctx.addIssue({ code: "custom", path: ["transportationPreferences", key], message: "Choose a transportation date within your stay." });
  }
}

export const guestDetailsSchema = z.object({
  breakfastOfferId: z.string().uuid().optional(),
  roomId: z.string().min(1).max(100).optional(),
  roomType: z.string().min(1).max(100),
  guests: integerInput(1, 8),
  ...bookingContactFields,
}).superRefine(checkBookedRide);

/** One booking for several rooms. `holdToken` is any room of the booking being edited. */
export const groupDetailsSchema = z.object({ rooms: groupRoomsSchema, ...bookingContactFields }).superRefine(checkBookedRide);

/** A guest form for one room, or for several when it lists `rooms`. */
export const bookingDetailsSchemaFor = (input: unknown) =>
  input && typeof input === "object" && "rooms" in input ? groupDetailsSchema : guestDetailsSchema;

export type SearchInput = z.infer<typeof searchSchema>;
export type GuestDetailsInput = z.infer<typeof guestDetailsSchema>;

export type AvailableRoomType = {
  id: string; name: string; description: string; maxGuests: number; beds: string;
  sizeSqm: number | null; amenities: string[]; nightlyRate: number; nights: number;
  subtotal: number; availableUnits: number; photos: string[]; rateVaries?: boolean;
  /** Set when a stay rule does not allow these dates. The rooms may still be free. */
  stayBlock?: StayBlock;
};


/** A catalog room type with no date context — browse mode. Never carries availability. */
export type RoomTypeSummary = {
  id: string; name: string; description: string; maxGuests: number; beds: string;
  sizeSqm: number | null; amenities: string[]; nightlyRate: number; photos: string[];
};

export function bookingGuestCapacity(rooms: readonly { maxGuests: number }[] | undefined) {
  return rooms?.length ? Math.min(8, Math.max(1, ...rooms.map((room) => room.maxGuests))) : 4;
}

/**
 * How the guest arrived at /booking/search: with a valid date pair (availability)
 * or without one (browse). `roomType` rides along in both modes and is validated
 * against live room data by the page, not here. Derived from the URL so
 * back/forward/refresh keep the same intent — there is no `mode` param.
 */
export type SearchIntent =
  | { mode: "availability"; checkIn: string; checkOut: string; guests: number; roomType?: string }
  | { mode: "browse"; roomType?: string; notice?: string; correction?: { field: "checkIn" | "checkOut" | "guests"; checkIn?: string; checkOut?: string } };

export function parseSearchIntent(raw: Record<string, string | string[] | undefined>, today = hotelToday()): SearchIntent {
  const single = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : undefined);
  const roomType = single("roomType");
  const checkIn = single("checkIn");
  const checkOut = single("checkOut");
  if (!checkIn && !checkOut) return { mode: "browse", roomType };
  const parsed = searchSchemaFor(today).safeParse({ checkIn, checkOut, guests: single("guests") ?? 2 });
  if (parsed.success) return { mode: "availability", ...parsed.data, roomType };
  // Invalid dates/guests fall back to a safe browse state; the first issue becomes the notice.
  const path = parsed.error.issues[0]?.path[0];
  const field = path === "checkIn" || path === "guests" ? path : "checkOut";
  return { mode: "browse", roomType, notice: validationMessage(parsed.error), correction: {
    field, checkIn: checkIn && isCalendarDate(checkIn) ? checkIn : "", checkOut: checkOut && isCalendarDate(checkOut) ? checkOut : "",
  } };
}

export function calculateNights(checkIn: string, checkOut: string) {
  if (!isCalendarDate(checkIn) || !isCalendarDate(checkOut)) return 0;
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

export const toCentavos = (pesos: number | string) => Math.round(Number(pesos) * 100);
export const fromCentavos = (centavos: number) => centavos / 100;

export function calculateReservationDeposit(total: number | string, policy: DepositPolicy) {
  const totalCentavos = Math.max(0, toCentavos(total));
  if (!policy.enabled) return { total: fromCentavos(totalCentavos), requiredDeposit: 0, remainingBalance: fromCentavos(totalCentavos) };
  const requiredCentavos = policy.calculationType === "percentage"
    ? Math.round(totalCentavos * policy.percentageBasisPoints / 10_000)
    : Math.min(totalCentavos, toCentavos(policy.fixedAmount));
  return {
    total: fromCentavos(totalCentavos),
    requiredDeposit: fromCentavos(requiredCentavos),
    remainingBalance: fromCentavos(totalCentavos - requiredCentavos),
  };
}

export function calculateFinancialState(total: number | string, paid: number | string) {
  const totalCentavos = Math.max(0, toCentavos(total));
  const paidCentavos = Math.min(totalCentavos, Math.max(0, toCentavos(paid)));
  return { total: fromCentavos(totalCentavos), paid: fromCentavos(paidCentavos), balance: fromCentavos(totalCentavos - paidCentavos) };
}

export const depositPolicyLabel = (policy: DepositPolicy) =>
  policy.calculationType === "percentage" ? `${policy.percentageBasisPoints / 100}%` : formatPeso(policy.fixedAmount);

// Re-exported so existing server-side importers keep working; client components
// must import it from "@/lib/format" directly to stay off the supabase chain.
export { formatPeso };

export function safeInternalPath(value: string | null | undefined, fallback = "/manager_dashboard") {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  try {
    const url = new URL(value, "http://haven.local");
    return url.origin === "http://haven.local" ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch { return fallback; }
}

export async function getDepositPolicy(): Promise<DepositPolicy> {
  if (!supabase) return DEFAULT_DEPOSIT_POLICY;
  const { data } = await supabase.from("reservation_deposit_policies")
    .select("enabled,calculation_type,percentage_basis_points,fixed_amount,hold_minutes,remaining_balance_due")
    .eq("key", "online_reservation").maybeSingle();
  if (!data) return DEFAULT_DEPOSIT_POLICY;
  return {
    enabled: Boolean(data.enabled),
    calculationType: data.calculation_type === "fixed" ? "fixed" : "percentage",
    percentageBasisPoints: Number(data.percentage_basis_points),
    fixedAmount: Number(data.fixed_amount),
    holdMinutes: Number(data.hold_minutes),
    remainingBalanceDue: String(data.remaining_balance_due),
  };
}

export function policyFromSnapshot(snapshot: unknown): DepositPolicy {
  if (!snapshot || typeof snapshot !== "object") return DEFAULT_DEPOSIT_POLICY;
  const value = snapshot as Record<string, unknown>;
  return {
    enabled: true,
    calculationType: value.calculationType === "fixed" ? "fixed" : "percentage",
    percentageBasisPoints: Number(value.percentageBasisPoints ?? DEFAULT_DEPOSIT_POLICY.percentageBasisPoints),
    fixedAmount: Number(value.fixedAmount ?? 0),
    holdMinutes: DEFAULT_DEPOSIT_POLICY.holdMinutes,
    remainingBalanceDue: String(value.remainingBalanceDue ?? DEFAULT_DEPOSIT_POLICY.remainingBalanceDue),
  };
}

export type InventoryRoomRow = { id?: string; type: string; status: string; housekeeping: string | null; administratively_active?: boolean | null };
export type BlockingReservationRow = {
  room_type: string; check_in: string; check_out: string; status: string;
  source?: string | null; payment_due_at?: string | null;
};
export type ActiveHoldRow = {
  room_type: string; check_in: string; check_out: string; status: string;
  expires_at: string; reservation_id?: string | null;
};
/** A room an approved late checkout keeps past check-in time, on the night the next guest would arrive. */
export type LateCheckoutRow = { room_type: string; night: string };
export type AvailabilityWindow = { checkIn: string; checkOut: string; now: string; today: string };

const addNight = (date: string) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

/**
 * Sellable units of one room type over the half-open stay `[checkIn, checkOut)`.
 * Pure: the rows may be any superset of the window, since the overlap rule filters
 * them here rather than relying on the caller's query. `getAvailability` narrows in
 * SQL only to move fewer rows.
 */
export function countAvailableUnits(
  roomType: string,
  window: AvailabilityWindow,
  rows: { rooms: InventoryRoomRow[]; reservations: BlockingReservationRow[]; holds: ActiveHoldRow[]; lateCheckouts?: LateCheckoutRow[]; blockedRoomIds?: ReadonlySet<string> },
) {
  const { checkIn, checkOut, now } = window;
  const overlaps = (row: { check_in: string; check_out: string }) =>
    rangesOverlap(row.check_in, row.check_out, checkIn, checkOut);
  // A room out of service can never be sold. Housekeeping state does not
  // remove a room from inventory (mirrors room_is_sellable, migration
  // 20261209050000): readiness is enforced at room assignment and check-in.
  const inventory = rows.rooms.filter((room) =>
    room.type === roomType && room.administratively_active !== false
    && (!room.id || !rows.blockedRoomIds?.has(room.id))
    && room.status !== "maintenance").length;
  const blocked = rows.reservations.filter((reservation) => {
    if (reservation.room_type !== roomType) return false;
    if (!isBlockingReservationStatus(reservation.status) || !overlaps(reservation)) return false;
    if (reservation.status !== "pending") return true;
    // An unpaid website reservation past its payment deadline has released its inventory.
    return String(reservation.source ?? "").toLowerCase() !== "website"
      || !reservation.payment_due_at || reservation.payment_due_at > now;
  });
  const held = rows.holds.filter((hold) =>
    hold.room_type === roomType && !hold.reservation_id && overlaps(hold)
    && ["active", "payment_submitted"].includes(hold.status) && hold.expires_at > now);
  // Mirrors hotel_available_units: the room is not ready for a guest arriving that day.
  const late = (rows.lateCheckouts ?? []).filter((row) => row.room_type === roomType && row.night >= checkIn && row.night < checkOut)
    .map((row) => ({ check_in: row.night, check_out: addNight(row.night) }));
  if (checkOut <= checkIn) return 0;
  // Net arrivals/departures on the same date before measuring demand. Checkout
  // is exclusive, so consecutive stays consume the same unit on different nights.
  const changes = new Map<string, number>();
  for (const row of [...blocked, ...held, ...late]) {
    const start = row.check_in < checkIn ? checkIn : row.check_in;
    const end = row.check_out > checkOut ? checkOut : row.check_out;
    changes.set(start, (changes.get(start) ?? 0) + 1);
    changes.set(end, (changes.get(end) ?? 0) - 1);
  }
  let demand = 0;
  let peak = 0;
  for (const date of [...changes.keys()].sort()) {
    demand += changes.get(date)!;
    peak = Math.max(peak, demand);
  }
  return Math.max(0, inventory - peak);
}

export async function getAvailability(input: SearchInput, retryTransientAuth = true, maxGuests = 8): Promise<AvailableRoomType[]> {
  if (!supabase) return [];
  const hotelTz = await getBookingTimezone();
  const parsed = searchSchemaFor(hotelToday(hotelTz), maxGuests).safeParse(input);
  if (!parsed.success) return [];
  const { checkIn, checkOut, guests } = parsed.data;
  const now = new Date().toISOString();
  const [{ data: types, error: typeError }, { data: rooms, error: roomError }, { data: reservations, error: reservationError }, { data: holds, error: holdError }, { data: maintenance, error: maintenanceError }, { data: plans, error: planError }, { data: lateCheckouts, error: lateError }, rules] = await Promise.all([
    supabase.from("room_types").select("id,name,description,max_guests,beds,size_sqm,amenities,base_rate,photo_urls").eq("active", true).gte("max_guests", guests),
    supabase.from("rooms").select("id,type,status,housekeeping,administratively_active"),
    supabase.from("reservations").select("room_type,check_in,check_out,status,source,payment_due_at").in("status", [...BLOCKING_RESERVATION_STATUSES]).lt("check_in", checkOut).gt("check_out", checkIn),
    supabase.from("booking_holds").select("room_type,check_in,check_out,status,expires_at,reservation_id").in("status", ["active","payment_submitted"]).gt("expires_at", now).lt("check_in", checkOut).gt("check_out", checkIn),
    supabase.from("maintenance_orders").select("room_id").in("status", ["open","assigned","in_progress","waiting_parts","deferred"]).in("serviceability_impact", ["blocked","out_of_service"]),
    supabase.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at").eq("status", "active"),
    supabase.rpc("stay_time_room_claims"),
    getActiveStayRules(checkIn, checkIn),
  ]);
  const queryError = typeError || roomError || reservationError || holdError || maintenanceError || planError || lateError;
  if (queryError) {
    if (retryTransientAuth && queryError.code === "PGRST303") {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return getAvailability(input, false, maxGuests);
    }
    throw new Error(`Availability query failed${queryError.code ? ` (${queryError.code})` : ""}`);
  }
  const nights = calculateNights(checkIn, checkOut);
  const window = { checkIn, checkOut, now, today: hotelToday(hotelTz) };
  const rows = { rooms: rooms ?? [], reservations: reservations ?? [], holds: holds ?? [], lateCheckouts: lateCheckouts ?? [], blockedRoomIds: new Set((maintenance ?? []).map((row) => row.room_id)) };
  // Estimates only — the create_booking_hold RPC is the pricing authority and
  // freezes the per-night rates it actually charges.
  return (types ?? []).map((type) => {
    const typePlans = ((plans ?? []) as RatePlan[]).filter((plan) => plan.room_type_id === type.id);
    const perNight = nightlyRates(type.base_rate, typePlans, checkIn, checkOut);
    const uniform = uniformRate(perNight);
    const rate = uniform ?? Math.min(...perNight.map((night) => night.rate));
    const subtotal = stayTotal(perNight);
    const block = stayBlock(rules, type.id, { checkIn, checkOut });
    return { ...(block ? { stayBlock: block } : {}), id: type.id, name: type.name, description: type.description, maxGuests: type.max_guests, beds: type.beds, sizeSqm: type.size_sqm, amenities: Array.isArray(type.amenities) ? type.amenities.map(String) : [], nightlyRate: rate, rateVaries: uniform == null, nights, subtotal, availableUnits: countAvailableUnits(type.name, window, rows), photos: Array.isArray(type.photo_urls) ? type.photo_urls.map(String) : [] };
  // Sold-out types and types a stay rule closes stay visible (Select disabled downstream)
  // instead of vanishing: bookable first, then free, cheapest first within each group.
  }).sort((a, b) => Number(isBookable(b)) - Number(isBookable(a)) || Number(b.availableUnits > 0) - Number(a.availableUnits > 0) || a.nightlyRate - b.nightlyRate);
}

export async function getRoomType(name: string, search: SearchInput) {
  return (await getAvailability(search)).find((room) => room.name === name) ?? null;
}

/** All active room types with no date context — the browse-mode catalog. Same source and photo chain as availability. */
export async function getRoomCatalog(): Promise<RoomTypeSummary[]> {
  if (!supabase) return [];
  const [{ data, error }, { data: plans }] = await Promise.all([
    supabase.from("room_types")
      .select("id,name,description,max_guests,beds,size_sqm,amenities,base_rate,photo_urls")
      .eq("active", true)
      .order("base_rate", { ascending: true }),
    supabase.from("room_rate_plans").select("id,room_type_id,nightly_rate,status").eq("status", "active"),
  ]);
  if (error) throw new Error(`Room catalog query failed${error.code ? ` (${error.code})` : ""}`);
  // "From" price: any active plan can price a night cheaper than base — the guest
  // should never see a higher figure than the best night actually on sale.
  return (data ?? []).map((type) => ({
    id: type.id, name: type.name, description: type.description, maxGuests: type.max_guests,
    beds: type.beds, sizeSqm: type.size_sqm,
    amenities: Array.isArray(type.amenities) ? type.amenities.map(String) : [],
    nightlyRate: fromRate(type.base_rate, ((plans ?? []) as RatePlan[]).filter((plan) => plan.room_type_id === type.id)),
    photos: Array.isArray(type.photo_urls) ? type.photo_urls.map(String) : [],
  }));
}

/** Sums transport line prices with centavo-safe arithmetic. */
export const transportTotal = (lines: readonly { name?: string | null; price?: number | string | null; note?: string | null }[] | null | undefined) =>
  fromCentavos((lines ?? []).reduce((sum, line) => sum + toCentavos(line?.price ?? 0), 0));

export async function getGuestProfile(userId: string, email?: string | null) {
  if (!supabase) return null;
  // Duplicate guest rows must never 500 the profile page: take the newest
  // linked row deterministically instead of maybeSingle (which throws on
  // multi-row results), and fail soft to null on any query error.
  try {
    const columns = "first_name,last_name,email,phone,address,nationality,special_requests";
    const { data: linked } = await supabase.from("guests").select(columns).eq("user_account_id", userId).order("created_at", { ascending: false }).limit(1);
    if (linked?.length || !email) return linked?.[0] ?? null;
    const { data } = await supabase.from("guests").select(columns).eq("email", email.toLowerCase()).is("user_account_id", null).order("created_at", { ascending: false }).limit(1);
    return data?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function getOwnedHold(token: string, userId: string) {
  if (!supabase || !z.guid().safeParse(token).success) return null;
  await supabase.rpc("expire_booking_holds");
  const { data, error } = await supabase.from("booking_holds").select("*").eq("token", token).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not load the booking hold.", { cause: error });
  return data;
}

export async function getActiveGuestHolds(userId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase.from("booking_holds")
    .select("token,booking_group_id,group_position,room_type,selected_room_number,check_in,check_out,expires_at,guest_count,total,deposit_required,deposit_policy_snapshot,request_options,special_requests,transportation_preferences")
    .eq("user_id", userId)
    .eq("status", "active")
    .is("reservation_id", null)
    .gt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true }).order("group_position", { ascending: true });
  if (error) throw new Error("Could not load active room holds.", { cause: error });
  return data ?? [];
}

const reservationColumns = "id,booking_group_id,group_position,confirmation_number,guest_name,guest_email,room_type,room_number,check_in,check_out,guests,status,total,deposit,deposit_required,deposit_policy_snapshot,payment_due_at,payment_status,payment_method,source,special_requests,request_options,transport_lines,transportation_preferences,expected_arrival,created_at";

export async function getGuestReservations(userId: string, statuses?: readonly string[]) {
  const client = supabase;
  if (!client) return [];
  await client.rpc("expire_booking_holds");
  return readAllRows(() => {
    const query = client.from("reservations").select(reservationColumns)
      .eq("user_id", userId).order("check_in", { ascending: false });
    return statuses ? query.in("status", statuses) : query;
  });
}

export async function getGuestReservation(userId: string, id: string) {
  if (!supabase) return null;
  await supabase.rpc("expire_booking_holds");
  const { data } = await supabase.from("reservations").select(reservationColumns).eq("id", id).eq("user_id", userId).maybeSingle();
  return data;
}
