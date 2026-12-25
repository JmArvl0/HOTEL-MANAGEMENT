import { coversNight, type HotelEvent } from "./events";
import type { HousekeepingForecast } from "./housekeeping";
import { FORECAST_DAYS, type InventoryForecast, type InventoryRisk } from "./inventory";
import { maintenanceRiskKey, type MaintenanceRiskReport } from "./maintenance";
import type { OccupancyDay, OccupancyForecast } from "./occupancy";
import { NIGHT_COVERING_STATUSES, occupancyRisk, shiftDate, type ReservationLike } from "./types";

/**
 * One plan from all four forecasts: what to do in the next seven days, and what changed since the last saved forecast.
 * Fixed rules over HAVEN's own figures. No AI writes a step, so it is the same for everyone and can be checked.
 * A role that may not read a forecast gets that forecast empty, so it gets no step from it.
 */
export type PlanView = "occupancy" | "rates" | "housekeeping" | "inventory" | "maintenance";
export interface PlanStep {
  id: string;
  tone: "bad" | "warn" | "watch";
  /** The day to act, or the day it happens. */
  date: string;
  title: string;
  detail: string;
  view: PlanView;
  /** What the button opens: the night, the item id or the repair key. */
  focus?: string;
}
export interface ForecastChange { date: string; title: string; detail: string }
/** What the last saved forecast before today said about each night. */
export interface PreviousForecast { issuedAt: string; nights: Record<string, { booked: number; expected: number | null }> }
export interface WeekPlan { from: string; through: string; steps: PlanStep[]; changes: ForecastChange[]; comparedWith: string | null }

export interface WeekPlanInput {
  today: string;
  occupancy: Pick<OccupancyForecast, "days">;
  housekeeping: Pick<HousekeepingForecast, "days">;
  inventory: Pick<InventoryForecast, "items">;
  maintenance: Pick<MaintenanceRiskReport, "risks">;
  /** Holidays are a planning record, so only the people who plan pass them. */
  events?: readonly HotelEvent[];
  /** True for the Manager and Owner, who set rates, order supplies and plan the staff. */
  leads?: boolean;
  reservations: readonly ReservationLike[];
  previous: PreviousForecast | null;
}

const PLAN_DAYS = 7;
/** Below this, a quiet night is worth a look at its rates. */
const QUIET_PCT = 40;
const MAX_SHORT_ITEMS = 2;
const MAX_CHANGES = 3;
/** A smaller move in the estimate is noise. */
const CHANGE_POINTS = 5;

const longDay = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
export const planDay = (date: string) => longDay.format(new Date(`${date}T00:00:00Z`));
const count = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
const some = (value: number, one: string, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;
const expectedPct = (day: OccupancyDay) => day.predictedOccupancyPct ?? day.knownOccupancyPct;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const names = (items: readonly { name: string }[]) => items.slice(0, 3).map(item => item.name).join(", ") + (items.length > 3 ? ` and ${items.length - 3} more` : "");

function nightSteps(nights: readonly OccupancyDay[], { events = [], leads }: WeekPlanInput): { steps: PlanStep[]; busiest?: OccupancyDay } {
  const steps: PlanStep[] = [];
  const holiday = (date: string) => events.filter(event => coversNight(event, date)).map(event => ` ${event.name} is on or next to this night.`)[0] ?? "";
  const size = (day: OccupancyDay) => day.predictedOccupied === undefined
    ? `${day.knownOccupied} of ${some(day.totalRooms, "room")} booked. There is too little history for an estimate.`
    : `About ${day.predictedOccupied} of ${some(day.totalRooms, "room")}, ${day.knownOccupied} booked now.`;
  const over = nights.find(day => day.overbookedRooms > 0);
  if (over) steps.push({
    id: `over:${over.date}`, tone: "bad", date: over.date, view: "occupancy", focus: over.date,
    title: `${some(over.overbookedRooms, "booking")} too many`,
    detail: `${over.knownOccupied} booked for ${some(over.serviceableRooms, "usable room")}. Find another room before the guests arrive.`,
  });
  const ranked = [...nights].sort((a, b) => expectedPct(b) - expectedPct(a) || a.date.localeCompare(b.date));
  const busiest = ranked[0] && expectedPct(ranked[0]) > 0 ? ranked[0] : undefined;
  if (busiest && busiest !== over) steps.push({
    id: `busy:${busiest.date}`, tone: occupancyRisk(expectedPct(busiest)) === "high" ? "warn" : "watch", date: busiest.date, view: "occupancy", focus: busiest.date,
    title: "Busiest night of the week", detail: size(busiest) + holiday(busiest.date),
  });
  const quiet = ranked.at(-1);
  if (leads && busiest && quiet && quiet !== busiest && quiet !== over && expectedPct(quiet) < QUIET_PCT) steps.push({
    id: `quiet:${quiet.date}`, tone: "watch", date: quiet.date, view: "rates",
    title: "Quietest night of the week", detail: `${size(quiet)} Check the rates for this night.${holiday(quiet.date)}`,
  });
  return { steps, busiest };
}

function cleaningStep({ housekeeping, today, leads }: WeekPlanInput, through: string): PlanStep[] {
  const cleans = (day: HousekeepingForecast["days"][number]) => day.checkoutCleans + day.stayoverServices;
  const day = housekeeping.days.filter(row => row.date >= today && row.date <= through).sort((a, b) => cleans(b) - cleans(a) || a.date.localeCompare(b.date))[0];
  if (!day || cleans(day) === 0) return [];
  const hours = day.estimatedLaborHours == null ? "" : `, about ${some(Math.round(day.estimatedLaborHours), "hour")} of work`;
  return [{
    id: `clean:${day.date}`, tone: day.workload === "high" ? "warn" : "watch", date: day.date, view: "housekeeping",
    title: "Most cleaning this week",
    detail: `${some(day.checkoutCleans, "checkout clean")} and ${some(day.stayoverServices, "stayover clean")}${hours}.${leads && day.workload === "high" ? " Plan more people that day." : ""}`,
  }];
}

function supplySteps({ inventory, today, leads }: WeekPlanInput): PlanStep[] {
  const short = inventory.items.filter(item => item.riskBasis === "predicted-shortage")
    .sort((a, b) => (b.projectedShortage ?? 0) / Math.max(1, b.predictedConsumption ?? 1) - (a.projectedShortage ?? 0) / Math.max(1, a.predictedConsumption ?? 1) || a.name.localeCompare(b.name));
  const low = inventory.items.filter(item => item.riskBasis === "predicted-below-reorder" || item.riskBasis === "current-low-stock");
  const one = (item: InventoryRisk): PlanStep => ({
    id: `short:${item.itemId}`, tone: "bad", date: today, view: "inventory", focus: item.itemId,
    title: `${item.name} will run short`,
    detail: `${count(item.currentStock)} ${item.unit} left, about ${count(item.predictedConsumption ?? 0)} needed in the next ${FORECAST_DAYS} days.${item.recommendedReorder ? leads ? ` Order at least ${count(item.recommendedReorder)}.` : ` Tell the Manager to order at least ${count(item.recommendedReorder)}.` : ""}`,
  });
  const rest = [...short.slice(MAX_SHORT_ITEMS), ...low];
  return [...short.slice(0, MAX_SHORT_ITEMS).map(one), ...(rest.length ? [{
    id: "low-stock", tone: "warn" as const, date: today, view: "inventory" as const, focus: rest[0].itemId,
    title: short.length ? `${some(rest.length, "more supply is", "more supplies are")} low` : `${some(rest.length, "supply is", "supplies are")} low`,
    detail: `${names(rest)}. ${leads ? "Reorder" : "Tell the Manager"} before the next busy night.`,
  }] : [])];
}

function repairStep({ maintenance, today }: WeekPlanInput, busiest: OccupancyDay | undefined): PlanStep[] {
  const high = maintenance.risks.filter(risk => risk.risk === "high").sort((a, b) => b.openIncidents - a.openIncidents || b.incidents90Days - a.incidents90Days);
  const first = high[0];
  if (!first) return [];
  const before = busiest && busiest.date > today ? shiftDate(busiest.date, -1) : today;
  return [{
    id: `repair:${maintenanceRiskKey(first)}`, tone: "warn", date: before, view: "maintenance", focus: maintenanceRiskKey(first),
    title: `Room ${first.roomNumber} keeps having the same problem`,
    detail: `${capital(first.assetName ?? first.category.replaceAll("_", " "))}: ${some(first.incidents90Days, "repair")} in 90 days. ${first.suggestedAction.replace(/\.?$/, ".")}${high.length > 1 ? ` ${some(high.length - 1, "other room or item has", "other rooms or items have")} this too.` : ""}`,
  }];
}

/** Why a night moved, from the bookings themselves. Bookings that left have no date here, so they are what does not add up. */
function reasonFor(date: string, change: number, since: string, reservations: readonly ReservationLike[]): string {
  const added = reservations.filter(stay => (NIGHT_COVERING_STATUSES as readonly string[]).includes(stay.status)
    && stay.check_in <= date && stay.check_out > date && Date.parse(stay.created_at) > Date.parse(since)).length;
  const left = added - change;
  const parts = [added > 0 && some(added, "new booking"), left > 0 && `${count(left)} cancelled or moved`, left < 0 && `${some(-left, "earlier booking")} confirmed or moved to this night`].filter(Boolean);
  if (change === 0) return parts.length ? `${parts.join(", ")}, so the number of booked rooms is the same.` : "No booking changed. HAVEN learned from one more past night.";
  return `${parts.join(", ")}.`;
}

function findChanges(nights: readonly OccupancyDay[], { previous, reservations }: WeekPlanInput): ForecastChange[] {
  if (!previous) return [];
  return nights.flatMap(day => {
    const then = previous.nights[day.date];
    if (!then) return [];
    const rooms = day.knownOccupied - then.booked;
    const points = then.expected === null || day.predictedOccupancyPct === undefined ? null : Math.round(day.predictedOccupancyPct - then.expected);
    if (rooms === 0 && Math.abs(points ?? 0) < CHANGE_POINTS) return [];
    const title = rooms ? `${some(Math.abs(rooms), rooms > 0 ? "more room" : "fewer room")} booked` : `Expected ${Math.abs(points!)} points ${points! > 0 ? "higher" : "lower"}`;
    const figures = [rooms && `${day.knownOccupied} booked, was ${then.booked}.`, points && `Expected ${count(day.predictedOccupancyPct!)}%, was ${count(then.expected!)}%.`].filter(Boolean).join(" ");
    return [{ size: Math.abs(rooms) * 100 + Math.abs(points ?? 0), date: day.date, title, detail: `${figures} ${reasonFor(day.date, rooms, previous.issuedAt, reservations)}` }];
  }).sort((a, b) => b.size - a.size).slice(0, MAX_CHANGES).map(({ date, title, detail }) => ({ date, title, detail }));
}

const RANK = { bad: 0, warn: 1, watch: 1 };

export function buildWeekPlan(input: WeekPlanInput): WeekPlan {
  const { today, previous } = input, through = shiftDate(today, PLAN_DAYS - 1);
  const nights = input.occupancy.days.filter(day => day.date >= today && day.date <= through && day.totalRooms > 0);
  const { steps, busiest } = nightSteps(nights, input);
  return {
    from: today, through,
    // Trouble first. The rest follows the calendar.
    steps: [...steps, ...cleaningStep(input, through), ...supplySteps(input), ...repairStep(input, busiest)]
      .sort((a, b) => RANK[a.tone] - RANK[b.tone] || a.date.localeCompare(b.date)),
    changes: findChanges(nights, input),
    comparedWith: nights.length ? previous?.issuedAt ?? null : null,
  };
}
