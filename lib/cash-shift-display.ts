import { HOTEL_TIME_ZONE } from "./format";
import type { Role } from "@/lib/types";

// Match booking's centavo arithmetic without importing its server/database dependencies.
const toCentavos = (amount: number) => Math.round(amount * 100);
const fromCentavos = (amount: number) => amount / 100;

export type CashRecord = Record<string, unknown>;
export function cashNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string" || typeof value === "string" && !value.trim()) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}
export function cashExpected(openingValue: unknown, netValue: unknown) {
  const opening = cashNumber(openingValue), net = cashNumber(netValue);
  return opening === null || net === null ? null : fromCentavos(toCentavos(opening) + toCentavos(net));
}
export function cashCountVariance(countValue: unknown, expectedValue: unknown) {
  const count = cashNumber(countValue), expected = cashNumber(expectedValue);
  return count === null || expected === null ? null : fromCentavos(toCentavos(count) - toCentavos(expected));
}
const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const localTime = new Intl.DateTimeFormat("en-PH", { timeZone: HOTEL_TIME_ZONE, dateStyle: "medium", timeStyle: "short" });
const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
export const cashMoney = (value: unknown) => {
  const amount = cashNumber(value);
  return amount === null ? "—" : pesos.format(amount);
};
export const cashDate = (value: unknown) => {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return "Time not supplied";
  return localTime.format(new Date(value));
};
export function cashDuration(shift: CashRecord, now: number) {
  const start = Date.parse(String(shift.opened_at ?? ""));
  const end = shift.status === "open" ? now : Date.parse(String(shift.closed_at ?? ""));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "Duration unavailable";
  const minutes = Math.floor((end - start) / 60000);
  return `${shift.status === "open" ? "Running" : "Duration"} ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
export function selectCashShifts(shifts: readonly CashRecord[]) {
  const sorted = [...shifts].sort((a, b) => (Date.parse(String(b.opened_at)) || 0) - (Date.parse(String(a.opened_at)) || 0));
  return { active: sorted.find(row => row.status === "open") ?? null, latestClosed: sorted.find(row => row.status === "closed" || row.status === "reconciled") ?? null };
}
export const canCloseDrawer = (shift: CashRecord, actorId: string, role: Role) =>
  // The opener closes their own drawer; the day-close Manager or the Owner may count and
  // close a drawer someone else left open (the RPC re-checks the Manager's designation).
  shift.status === "open" && (role === "manager" || role === "owner" || role === "front_desk" && shift.staff_user_id === actorId);
export function shiftCashBasis(shift: CashRecord, transactions: readonly CashRecord[]) {
  const linked = transactions.filter(row => String(row.cash_shift_id ?? "") === String(shift.id));
  const paid = linked.filter(row => row.status === "paid");
  const refunds = paid.filter(row => row.purpose === "refund").length;
  let incoming = 0, outgoing = 0;
  const amountsKnown = paid.every(row => cashNumber(row.amount) !== null);
  for (const row of paid) {
    const amount = toCentavos(cashNumber(row.amount) ?? 0);
    if (row.purpose === "refund") outgoing += amount; else incoming += amount;
  }
  const opening = cashNumber(shift.opening_amount), net = cashNumber(shift.collected);
  const expected = shift.status === "open"
    ? cashExpected(opening, net)
    : cashNumber(shift.expected_cash);
  const agrees = amountsKnown && opening !== null && (shift.status === "open"
    ? net !== null && incoming - outgoing === toCentavos(net)
    : expected !== null && toCentavos(opening) + incoming - outgoing === toCentavos(expected));
  return { linked, expected, payments: paid.length - refunds, refunds,
    incoming: amountsKnown ? fromCentavos(incoming) : null, outgoing: amountsKnown ? fromCentavos(outgoing) : null, agrees };
}
export function cashDifference(value: unknown) {
  const amount = cashNumber(value);
  return { label: amount === null ? "Difference unavailable" : amount === 0 ? "Balanced" : amount < 0 ? "Short by" : "Over by", amount: amount === null ? null : Math.abs(amount), tone: amount === null ? "neutral" : amount === 0 ? "balanced" : "variance" };
}

export function filterCashHistory(shifts: readonly CashRecord[], search: string, status: string, difference = "all", from = "", to = "") {
  const term = search.trim().toLowerCase().replace(/^#/, "");
  return shifts.filter(row => {
    if (status !== "all" && row.status !== status) return false;
    if (term && ![row.id, row.staff_name, row.location].some(field => String(field ?? "").toLowerCase().includes(term))) return false;
    if (difference !== "all") {
      const value = row.status === "open" ? null : cashNumber(row.variance);
      if (value === null || difference !== (value < 0 ? "short" : value > 0 ? "over" : "balanced")) return false;
    }
    if (!from && !to) return true;
    const opened = Date.parse(String(row.opened_at));
    if (!Number.isFinite(opened)) return false;
    const day = localDay.format(opened);
    return (!from || day >= from) && (!to || day <= to);
  });
}

// Missing counts cannot contribute a zero to a financial total.
export function recordedVariance(shifts: readonly CashRecord[]) {
  let sum = 0;
  let records = 0;
  for (const shift of shifts) {
    if (shift.status !== "closed" && shift.status !== "reconciled") continue;
    const amount = cashNumber(shift.variance);
    if (amount === null) return null;
    sum += toCentavos(amount);
    records++;
  }
  return records ? fromCentavos(sum) : null;
}
