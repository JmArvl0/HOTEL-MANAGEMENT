import { analyticsDay, hotelMidnight, NIGHT_COVERING_PAST_STATUSES, NIGHT_COVERING_STATUSES, shiftDate, toNumber, type DataQuality, type InventoryItemLike, type InventoryMovementLike, type ReservationLike, type RiskLevel } from "./types";

/**
 * INVENTORY DEMAND / SHORTAGE FORECAST — genuinely predictive, deliberately
 * distinct from the existing low-stock alert (quantity < reorder point):
 * a shortage is predicted when forecast 3-day consumption will exceed stock.
 *
 * Consumption forecasts come ONLY from recorded inventory_movements. HAVEN's
 * original schema stored current quantities only, so items without movement
 * history honestly report "insufficient history" instead of a fabricated
 * number — the movement log added in the innovation migration is the fix.
 */

export const INVENTORY_MODEL_VERSION = "inventory-v5";
export const FORECAST_DAYS = 3;
const MOVEMENT_WINDOW_DAYS = 30;
const MIN_MOVEMENT_DAYS = 7;
const QUANTITY_SCALE = 100;
/** Guest-nights the recorded usage days must cover before usage is tied to guests. */
const MIN_GUEST_NIGHTS = 10;

export interface InventoryRisk {
  itemId: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  reorderPoint: number;
  predictedConsumption: number | null;
  projectedShortage: number | null;
  recommendedReorder: number | null;
  risk: RiskLevel;
  riskBasis: "predicted-shortage" | "predicted-below-reorder" | "current-low-stock" | "none";
  dataQuality: DataQuality;
  movementDays: number;
  eligibleDays: number;
  belowReorderPoint: boolean;
  /** Recorded daily consumption and the daily mean underlying the three-day forecast. */
  usageHistory?: { date: string; quantity: number | null }[];
  dailyExpected?: number;
  /** "guests": usage per guest-night x guests booked for the next 3 nights. "flat": average daily use. */
  basis?: "guests" | "flat";
  /** Recorded use per guest-night, when the forecast is tied to guests. */
  perGuestNight?: number;
}

export interface InventoryForecast {
  today: string;
  /** Guests booked for each of the next 3 nights, and the average over the recorded usage days. */
  guests?: { upcoming: { date: string; guests: number }[]; usualPerNight: number | null };
  items: InventoryRisk[];
  attentionCount: number;
  shortageCount: number;
  method: string;
  notes: string[];
}

export interface InventoryInput {
  items: InventoryItemLike[];
  movements: InventoryMovementLike[];
  today: string;
  /** When given, usage is tied to guest-nights so a busier week forecasts more use. */
  reservations?: ReservationLike[];
}

/** Guests staying on the night of `date`. Past nights include checked-out stays. */
export function guestsOnNight(reservations: readonly ReservationLike[], date: string, past: boolean): number {
  const statuses: readonly string[] = past ? NIGHT_COVERING_PAST_STATUSES : NIGHT_COVERING_STATUSES;
  return reservations.reduce((sum, stay) => statuses.includes(stay.status) && stay.check_in <= date && stay.check_out > date
    ? sum + Math.max(1, Math.round(Number(stay.guests) || 1)) : sum, 0);
}

export function forecastInventory(input: InventoryInput): InventoryForecast {
  const windowStart = shiftDate(input.today, -MOVEMENT_WINDOW_DAYS);
  const notes: string[] = [];
  const consumptionByItem = dailyRecordedConsumption(input.movements, windowStart, shiftDate(input.today, -1));
  const reservations = input.reservations;
  const upcoming = reservations ? Array.from({ length: FORECAST_DAYS }, (_, index) => {
    const date = shiftDate(input.today, index);
    return { date, guests: guestsOnNight(reservations, date, false) };
  }) : null;
  const upcomingGuests = upcoming?.reduce((sum, day) => sum + day.guests, 0) ?? 0;
  const pastGuests = new Map<string, number>();
  const guestsOn = (date: string) => {
    if (!reservations) return 0;
    if (!pastGuests.has(date)) pastGuests.set(date, guestsOnNight(reservations, date, true));
    return pastGuests.get(date)!;
  };
  const recordedGuestDays = new Map<string, number>();
  const items: InventoryRisk[] = input.items.map((item) => {
    const currentStock = toNumber(item.quantity);
    const reorderPoint = toNumber(item.reorder_point);
    const createdDay = item.created_at ? analyticsDay(item.created_at) : "";
    const firstClosedDay = createdDay && Date.parse(item.created_at!) > Date.parse(hotelMidnight(createdDay))
      ? shiftDate(createdDay, 1) : createdDay || windowStart;
    const eligibleDays = Array.from({ length: MOVEMENT_WINDOW_DAYS }, (_, index) => shiftDate(windowStart, index))
      .filter(date => date >= firstClosedDay);
    const recorded = consumptionByItem.get(item.id);
    const quantities = eligibleDays.flatMap(date => recorded?.has(date) ? [recorded.get(date)!] : []);
    const movementDays = quantities.length;
    const belowReorderPoint = currentStock <= reorderPoint;
    const usageHistory = Array.from({ length: 14 }, (_, index) => {
      const date = shiftDate(input.today, index - 14);
      return { date, quantity: date >= firstClosedDay ? recorded?.get(date) ?? null : null };
    });

    // Not enough consumption history: report the current-stock facts only.
    if (movementDays < MIN_MOVEMENT_DAYS) {
      const low = currentStock <= reorderPoint;
      return {
        itemId: item.id, name: item.name, category: item.category, unit: item.unit,
        currentStock, reorderPoint,
        predictedConsumption: null, projectedShortage: null, recommendedReorder: null,
        risk: low ? "high" : "low",
        riskBasis: low ? "current-low-stock" : "none",
        dataQuality: "limited",
        movementDays, eligibleDays: eligibleDays.length, belowReorderPoint, usageHistory
      };
    }

    // Inventory movements and stock quantities are recorded to two decimal places.
    const usedHundredths = quantities.reduce((sum, quantity) => sum + Math.round(quantity * QUANTITY_SCALE), 0);
    const flatDaily = usedHundredths / movementDays;
    // Tie usage to guests when the recorded days had enough guests to learn from:
    // use per guest-night on those days x guests already booked for the next 3 nights.
    const recordedDays = eligibleDays.filter(date => recorded?.has(date));
    for (const date of recordedDays) recordedGuestDays.set(date, guestsOn(date));
    const recordedGuests = recordedDays.reduce((sum, date) => sum + guestsOn(date), 0);
    const byGuests = Boolean(reservations) && recordedGuests >= MIN_GUEST_NIGHTS;
    const perGuestHundredths = byGuests ? usedHundredths / recordedGuests : 0;
    const forecastHundredths = Math.round(byGuests ? perGuestHundredths * upcomingGuests : flatDaily * FORECAST_DAYS);
    const dailyHundredths = forecastHundredths / FORECAST_DAYS;
    const stockAfterForecast = Math.round(currentStock * QUANTITY_SCALE) - forecastHundredths;
    const reorderHundredths = Math.round(reorderPoint * QUANTITY_SCALE);
    const predictedConsumption = forecastHundredths / QUANTITY_SCALE;
    const projectedShortage = Math.max(0, -stockAfterForecast) / QUANTITY_SCALE;
    const projectedBelowReorder = stockAfterForecast <= reorderHundredths;
    const risk: RiskLevel = projectedShortage > 0 ? "high" : projectedBelowReorder ? "medium" : "low";
    return {
      itemId: item.id, name: item.name, category: item.category, unit: item.unit,
      currentStock, reorderPoint,
      predictedConsumption,
      projectedShortage,
      recommendedReorder: Math.max(0, reorderHundredths - stockAfterForecast) / QUANTITY_SCALE,
      risk,
      riskBasis: projectedShortage > 0 ? "predicted-shortage" : belowReorderPoint ? "current-low-stock" : projectedBelowReorder ? "predicted-below-reorder" : "none",
      dataQuality: movementDays >= 14 && movementDays >= eligibleDays.length * 0.8 ? "medium" : "limited",
      movementDays, eligibleDays: eligibleDays.length, belowReorderPoint, usageHistory, dailyExpected: Math.round(dailyHundredths) / QUANTITY_SCALE,
      basis: byGuests ? "guests" : "flat",
      ...(byGuests ? { perGuestNight: Math.round(perGuestHundredths) / QUANTITY_SCALE } : {})
    };
  });

  const withoutHistory = items.filter((item) => item.predictedConsumption === null).length;
  if (withoutHistory > 0) {
    notes.push(`${withoutHistory} of ${items.length} items have fewer than ${MIN_MOVEMENT_DAYS} days of recorded consumption — for those, only current stock levels are reported. Consumption logging (inventory movements) is what makes the shortage forecast possible.`);
  }

  const tied = items.filter(item => item.basis === "guests").length;
  if (reservations && tied < items.filter(item => item.predictedConsumption !== null).length) {
    notes.push(`Items whose recorded use days had fewer than ${MIN_GUEST_NIGHTS} guest-nights in total use the plain daily average instead of guests booked.`);
  }
  const usualPerNight = recordedGuestDays.size
    ? Math.round([...recordedGuestDays.values()].reduce((sum, value) => sum + value, 0) / recordedGuestDays.size * 10) / 10 : null;

  return {
    today: input.today,
    ...(upcoming ? { guests: { upcoming, usualPerNight } } : {}),
    items,
    attentionCount: items.filter(item => item.riskBasis !== "none").length,
    shortageCount: items.filter((item) => item.projectedShortage !== null && item.projectedShortage > 0).length,
    method: reservations
      ? `Use per guest-night on recorded days within the last ${MOVEMENT_WINDOW_DAYS} closed hotel days × guests already booked for the next ${FORECAST_DAYS} nights. Items with too few guest-nights use the daily average. Gaps are excluded.`
      : `Mean recorded daily use within the last ${MOVEMENT_WINDOW_DAYS} closed hotel days × ${FORECAST_DAYS} days. Gaps are excluded.`,
    notes
  };
}

/** A missing movement does not establish that an item had no usage. */
export function dailyRecordedConsumption(movements: InventoryMovementLike[], from: string, through: string) {
  const items = new Map<string, Map<string, number>>();
  for (const movement of movements) {
    if (movement.direction !== "consumption") continue;
    const date = analyticsDay(movement.created_at);
    const quantity = Number(movement.quantity);
    if (date < from || date > through || !Number.isFinite(quantity) || quantity < 0) continue;
    let item = items.get(movement.item_id);
    if (!item) {
      item = new Map();
      items.set(movement.item_id, item);
    }
    item.set(date, (item.get(date) ?? 0) + quantity);
  }
  return items;
}

/** Actual consumption for an item over a window — used by prediction-vs-actual evaluation. */
export function actualConsumption(movements: InventoryMovementLike[], itemId: string, from: string, to: string): number {
  return movements
    .filter((movement) => movement.item_id === itemId && movement.direction === "consumption" && analyticsDay(movement.created_at) >= from && analyticsDay(movement.created_at) <= to)
    .reduce((sum, movement) => sum + toNumber(movement.quantity), 0);
}
