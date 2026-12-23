import type { Section } from "@/config/role-navigation";
import { shiftDate } from "@/lib/analytics/types";
import type { DataQuality } from "@/lib/analytics/types";
import type { HousekeepingForecast } from "@/lib/analytics/housekeeping";
import type { InventoryForecast } from "@/lib/analytics/inventory";
import type { OccupancyForecast } from "@/lib/analytics/occupancy";
import type { CommandCenterData } from "@/lib/command-center";

/**
 * The figures on the HAVEN AI page. Fixed rules over two existing reads, with no AI:
 * the hotel overview (/api/staff/command-center) and Predictive Analytics (/api/analytics/insights).
 * A figure that could not be read is never shown as 0.
 */
export type Overview = Pick<CommandCenterData, "today" | "board" | "work" | "approvals">;
export interface Forecasts { generatedAt: string; views: string[]; occupancy: Pick<OccupancyForecast, "today" | "days">; housekeeping: Pick<HousekeepingForecast, "days">; inventory: Pick<InventoryForecast, "items"> }
/** Undefined while the first read runs. Null data means the read failed. */
export type Read<T> = { data: T | null; tried: string } | undefined;

export type Place = "requests" | "maintenance" | "housekeeping" | "rooms" | "approvals" | "arrivals" | "departures" | "transport" | "forecast" | "stock";
export const PLACE_SECTION: Record<Place, Section> = {
  requests: "guest_requests", maintenance: "maintenance_orders", housekeeping: "housekeeping_tasks", rooms: "room_rack", approvals: "approvals",
  arrivals: "reservations", departures: "reservations", transport: "transportation", forecast: "insights", stock: "inventory",
};
export type When = "now" | "today" | "tomorrow" | "soon";
/** bad: act now. warn: decide or plan. plan: forecast. ok: on record. */
export type Tone = "bad" | "warn" | "plan" | "ok";

interface Reading {
  /** Null when the records were read but there is not enough history for a forecast. */
  value: number | null;
  say: string;
  tone?: Tone;
  at: string;
  lines: [string, string][];
  basis?: string;
  now: string;
  lead?: { count: number; headline: string; detail: string };
}
interface Rule { id: string; when: When; label: string; place: Place; from: string; how: string; forecast: boolean; read: (overview: Read<Overview>, forecasts: Read<Forecasts>) => Reading | null | undefined }
export type Figure = Omit<Rule, "read"> & ({ state: "read"; reading: Reading } | { state: "failed"; tried: string } | { state: "loading" });

const count = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
const QUALITY: Record<DataQuality, string> = { high: "Good data.", medium: "Fair data.", limited: "Limited data, so use it with care." };

type Common = [id: string, when: When, label: string, place: Place, how: string];
const live = (...[id, when, label, place, how]: Common) => (read: (data: Overview) => Reading | null): Rule =>
  ({ id, when, label, place, how, from: "Hotel overview", forecast: false, read: overview => overview && (overview.data && read(overview.data)) });
const planned = (forecast: boolean, view: string, ...[id, when, label, place, how]: Common) => (read: (data: Forecasts) => Reading | null): Rule =>
  ({ id, when, label, place, how, from: "Predictive Analytics", forecast, read: (_, forecasts) => forecasts && (forecasts.data?.views.includes(view) ? read(forecasts.data) : null) });
const tomorrowOf = <T extends { date: string }>(data: Forecasts, days: T[]) => days.find(day => day.date === shiftDate(data.occupancy.today, 1));

const RULES: Rule[] = [
  live("requests", "now", "Guest requests", "requests", "Requests that are open or being worked on. Past due means the due time or the hotel's time limit has passed.")(({ work: { data } }) => {
    if (!data || data.requests === null || data.overdueRequests === null || !data.freshness.requests) return null;
    const { requests, overdueRequests: late } = data;
    return { value: requests, say: late ? `${count(late)} past due` : requests ? "None past due" : "None open", tone: late ? "bad" : "ok", at: data.freshness.requests, lines: [["Open", count(requests)], ["Past due", count(late)]], now: plural(requests, "request open", "requests open"),
      lead: late ? { count: late, headline: plural(late, "guest request is past due", "guest requests are past due"), detail: `${plural(requests, "request is", "requests are")} open right now.` } : undefined };
  }),
  live("repairs", "now", "Repairs", "maintenance", "Repairs that are not fixed or cancelled. Urgent counts critical and urgent ones.")(({ work: { data } }) => {
    if (!data || data.maintenance === null || data.criticalMaintenance === null || !data.freshness.maintenance) return null;
    const { maintenance: open, criticalMaintenance: urgent } = data;
    return { value: open, say: urgent ? `${count(urgent)} urgent` : open ? "None urgent" : "None open", tone: urgent ? "bad" : "ok", at: data.freshness.maintenance, lines: [["Open", count(open)], ["Urgent", count(urgent)]], now: plural(open, "repair open", "repairs open"),
      lead: urgent ? { count: urgent, headline: plural(urgent, "urgent repair is open", "urgent repairs are open"), detail: `${plural(open, "repair is", "repairs are")} open right now.` } : undefined };
  }),
  live("cleaning", "now", "Cleaning tasks", "housekeeping", "Cleaning tasks that are not finished. Late means the hotel's time limit for cleaning has passed.")(({ work: { data } }) => {
    if (!data || data.housekeeping === null || data.overdueHousekeeping === null || !data.freshness.housekeeping) return null;
    const { housekeeping: open, overdueHousekeeping: late } = data;
    return { value: open, say: late ? `${count(late)} late` : open ? "None late" : "None open", tone: late ? "bad" : "ok", at: data.freshness.housekeeping, lines: [["Not finished", count(open)], ["Late", count(late)]], now: plural(open, "cleaning task open", "cleaning tasks open"),
      lead: late ? { count: late, headline: plural(late, "cleaning task is late", "cleaning tasks are late"), detail: `${plural(open, "task is", "tasks are")} not finished.` } : undefined };
  }),
  live("ready", "now", "Rooms ready", "rooms", "Clean, free rooms that can be given to a guest now.")(({ board: { data, at } }) => data && at ? {
    value: data.ready, say: data.dirty ? `${count(data.dirty)} to clean` : "None to clean", at, now: plural(data.ready, "room ready", "rooms ready"),
    lines: [["Ready", count(data.ready)], ["To clean", count(data.dirty)], ["Occupied", count(data.occupied)], ["Blocked", count(data.blocked)]] } : null),
  live("approvals", "now", "Approvals", "approvals", "Pending requests that need a decision at your level.")(({ approvals: { data, at } }) => data !== null && at ? {
    value: data, say: data ? "Waiting for you" : "None waiting", tone: data ? "warn" : "ok", at, lines: [["Waiting for you", count(data)]], now: plural(data, "approval waiting", "approvals waiting"),
    lead: data ? { count: data, headline: plural(data, "approval is waiting for you", "approvals are waiting for you"), detail: "Your team needs a decision before these can move." } : undefined } : null),
  live("arrivals", "today", "Arrivals left", "arrivals", "Bookings that arrive today and are not checked in yet.")(({ board: { data, at } }) => data && at ? {
    value: data.arrivalRemaining, say: data.arrivalRemaining ? "To check in" : data.arrivalTotal ? "All checked in" : "None due", at, now: plural(data.arrivalRemaining, "arrival left", "arrivals left"),
    lines: [["Arriving today", count(data.arrivalTotal)], ["Checked in", count(data.arrivalTotal - data.arrivalRemaining)], ["Still to come", count(data.arrivalRemaining)]] } : null),
  live("departures", "today", "Departures left", "departures", "Bookings that leave today and are not checked out yet.")(({ board: { data, at } }) => data && at ? {
    value: data.departureRemaining, say: data.departureRemaining ? "To check out" : data.departureTotal ? "All checked out" : "None due", at, now: plural(data.departureRemaining, "departure left", "departures left"),
    lines: [["Leaving today", count(data.departureTotal)], ["Checked out", count(data.departureTotal - data.departureRemaining)], ["Still to leave", count(data.departureRemaining)]] } : null),
  live("rides", "today", "Rides today", "transport", "Rides with a pickup today that are not finished or cancelled.")(({ work: { data } }) => data && data.trips !== null && data.freshness.transport ? {
    value: data.trips, say: data.trips ? "Not finished" : "None left", at: data.freshness.transport, lines: [["Not finished", count(data.trips)]], now: plural(data.trips, "ride left today", "rides left today") } : null),
  planned(false, "occupancy", "booked", "tomorrow", "Rooms booked", "forecast", "Bookings already made for tomorrow night.")(data => {
    const day = tomorrowOf(data, data.occupancy.days);
    return day ? { value: day.knownOccupied, say: day.overbookedRooms ? `${count(day.overbookedRooms)} too many` : `${day.knownOccupancyPct}% full`, tone: day.overbookedRooms ? "warn" : "ok", at: data.generatedAt, now: plural(day.knownOccupied, "room booked", "rooms booked"),
      lines: [["Rooms booked", count(day.knownOccupied)], ["All rooms", count(day.totalRooms)], ["Rooms that can be used", count(day.serviceableRooms)], ["Booked", `${day.knownOccupancyPct}%`]] } : null;
  }),
  planned(true, "occupancy", "expected", "tomorrow", "Rooms expected", "forecast", "Rooms booked now, plus how many rooms are usually added or cancelled this close to the night.")(data => {
    const day = tomorrowOf(data, data.occupancy.days);
    if (!day) return null;
    const expected = day.predictedOccupied, nights = plural(day.basisObservations, "past night", "past nights");
    if (expected === undefined) return { value: null, say: "No forecast yet", at: data.generatedAt, now: "no forecast yet", lines: [["Booked now", count(day.knownOccupied)]], basis: `HAVEN has only ${nights} to compare. It needs more before it can forecast.` };
    const change = expected - day.knownOccupied;
    return { value: expected, say: `${day.predictedOccupancyPct}% full`, at: data.generatedAt, now: plural(expected, "room expected", "rooms expected"), basis: `Based on ${nights}. ${QUALITY[day.dataQuality]}`,
      lines: [["Booked now", count(day.knownOccupied)], ["Expected change", `${change > 0 ? "+" : ""}${count(change)}`], ["Expected", count(expected)]] };
  }),
  planned(true, "housekeeping", "cleans", "tomorrow", "Checkout cleans", "forecast", "Counted from tomorrow's departures and the guests who stay on.")(data => {
    const day = tomorrowOf(data, data.housekeeping.days);
    return day ? { value: day.checkoutCleans, say: `${plural(day.stayoverServices, "stayover", "stayovers")} too`, at: data.generatedAt, now: plural(day.checkoutCleans, "checkout clean", "checkout cleans"), basis: "Based on current bookings. New or changed bookings will move it.",
      lines: [["Checkout cleans", count(day.checkoutCleans)], ["Stayover services", count(day.stayoverServices)], ["Inspections", count(day.inspections)]] } : null;
  }),
  planned(true, "inventory", "supplies", "soon", "Supplies short", "stock", "Expected use for the next 3 nights, compared with what is in stock.")(data => {
    const { items } = data.inventory, at = data.generatedAt;
    const short = items.flatMap(item => item.projectedShortage ? [{ ...item, by: item.projectedShortage }] : []), unknown = items.filter(item => item.projectedShortage === null).length, low = items.filter(item => item.belowReorderPoint).length;
    const amount = (n: number, unit: string) => `${count(n)} ${unit}`, rest: [string, string][] = [["Supplies at or below reorder level", count(low)], ...(unknown ? [["Supplies with no usage history", count(unknown)] as [string, string]] : [])];
    if (items.length && unknown === items.length) return { value: null, say: "No forecast yet", at, now: "no forecast yet", lines: rest, basis: "No supply has enough recorded use to forecast." };
    const [top] = short, basis = `Based on recorded use.${unknown ? ` ${plural(unknown, "supply has", "supplies have")} no usage history and ${unknown === 1 ? "is" : "are"} not in this count.` : ""}`;
    if (!top) return { value: 0, say: items.length ? "None expected" : "No supplies listed", at, now: "no supply expected to run short", lines: rest, basis };
    return { value: short.length, say: short.length === 1 ? `${top.name}, short by ${count(top.by)}` : `${top.name} and ${count(short.length - 1)} more`, tone: "warn", at, now: plural(short.length, "supply running short", "supplies running short"), basis,
      lines: [...(short.length === 1 ? [["In stock", amount(top.currentStock, top.unit)], ["Expected use", amount(top.predictedConsumption ?? 0, top.unit)], ["Short by", amount(top.by, top.unit)]] as [string, string][]
        : short.slice(0, 5).map((item): [string, string] => [item.name, `Short by ${amount(item.by, item.unit)}`])), ...rest],
      lead: { count: short.length, headline: short.length === 1 ? `${top.name} may run out in the next 3 nights` : `${count(short.length)} supplies may run out in the next 3 nights`, detail: `Forecast. ${top.name} may be short by ${amount(top.by, top.unit)}.` } };
  }),
];

export function buildFigures(overview: Read<Overview>, forecasts: Read<Forecasts>): Figure[] {
  return RULES.map(({ read, ...rule }) => {
    const reading = read(overview, forecasts);
    if (reading === undefined) return { ...rule, state: "loading" };
    if (reading === null) return { ...rule, state: "failed", tried: (rule.from === "Hotel overview" ? overview : forecasts)!.tried };
    return { ...rule, state: "read", reading: { ...reading, tone: reading.tone ?? (rule.forecast ? "plan" : "ok") } };
  });
}

/** What the page leads with. The order is fixed: guests first, then rooms, then decisions, then planning. */
const LEAD_ORDER = ["requests", "repairs", "cleaning", "approvals", "supplies"];
export type Lead = { kind: "loading" } | { kind: "act"; figure: Figure; count: number; headline: string; detail: string; missed: string[] } | { kind: "clear"; detail: string } | { kind: "unsure"; missed: string[]; all: boolean };
export function chooseLead(figures: Figure[]): Lead {
  const checks = LEAD_ORDER.map(id => figures.find(figure => figure.id === id)!), missed: string[] = checks.flatMap(figure => figure.state === "failed" ? [figure.label] : []);
  for (const figure of checks) {
    // Wait for a more important check before leading with a lesser one.
    if (figure.state === "loading") return { kind: "loading" };
    if (figure.state === "read" && figure.reading.lead) return { kind: "act", figure, ...figure.reading.lead, missed };
  }
  if (missed.length) return { kind: "unsure", missed, all: missed.length === checks.length };
  const supplies = checks[4], forecasted = supplies.state === "read" && supplies.reading.value !== null;
  return { kind: "clear", detail: `No past due request, urgent repair, late cleaning or waiting approval.${forecasted ? " No supply is expected to run short." : " Supplies have no forecast yet."}` };
}
