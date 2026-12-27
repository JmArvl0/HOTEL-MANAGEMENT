import { formatPeso } from "./format";
import { arrivalReadinessAction, readinessLabels, type Readiness } from "./hotel-operations";
import { reservationNextAction, reservationPreview } from "./reservation-workspace";
import type { RackReservation, RackRoom } from "./room-rack";

export type BookingDestination = "booking" | "arrival" | "folio" | "checkout";
type Task = { destination: BookingDestination; label: string; priority?: boolean };
const day = 86_400_000;
const dates = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function stayLabel(row: RackReservation) {
  const first = Date.parse(row.check_in.slice(0, 10));
  const last = Date.parse(row.check_out.slice(0, 10));
  const nights = (last - first) / day;
  if (!(nights > 0)) return "Stay dates unavailable";
  return `${dates.formatRange(first, last)} · ${nights} ${nights === 1 ? "night" : "nights"}`;
}

const paymentNames: Record<string, string> = {
  unpaid: "Unpaid", paid: "Paid", deposit: "Deposit paid", partial: "Partial payment",
  pending: "Payment pending", pending_verification: "Verification pending", failed: "Payment failed",
  credit: "Credit", refunded: "Refunded", partial_refund: "Partial refund",
};

export function bookingPayment(row: RackReservation) {
  const status = row.payment_status;
  const label = paymentNames[status ?? ""] ?? "Payment not recorded";
  const value = row.folio_balance;
  if (value == null || !Number.isFinite(Number(value))) return { title: "Balance unavailable", note: label, tone: "muted" };
  const balance = Number(value);
  if (balance > 0) return { title: `${formatPeso(balance)} due`, note: label, tone: status === "unpaid" ? "danger" : "warning" };
  if (balance < 0) return { title: `${formatPeso(-balance)} credit`, note: label, tone: "info" };
  if (status === "paid") return { title: "Settled", note: "No outstanding folio balance", tone: "success" };
  return { title: label, note: "No outstanding folio balance", tone: status === "unpaid" || status === "failed" ? "danger" : "muted" };
}

export function bookingState(row: RackReservation, today: string, rooms: RackRoom[], blocked: Set<string>,
  canOperate: boolean, assessment?: Readiness, checking = false) {
  const arrival = row.status === "confirmed" && row.check_in.slice(0, 10) <= today;
  const inHouse = row.status === "checked_in";
  const due = inHouse && row.check_out.slice(0, 10) <= today;
  const overdue = due && row.check_out.slice(0, 10) < today;
  // Use the same order as the check-in wizard even when the server returns
  // the room blocker before the guest or payment requirement.
  const codes = arrival && assessment ? [...assessment.checkIn].sort((a, b) =>
    arrivalReadinessAction([a]).step - arrivalReadinessAction([b]).step) : undefined;
  const issues = codes ? codes.map(code => readinessLabels[code] ?? code.replaceAll("_", " "))
    : reservationPreview(row, rooms, blocked, today);
  if (due && row.folio_balance == null) issues.push("Balance unavailable");

  let task: Task = { destination: "booking", label: "View reservation" };
  if (canOperate && inHouse) {
    task = due ? { destination: "checkout", label: "Review checkout", priority: true }
      : { destination: "folio", label: "View folio" };
  } else if (canOperate && arrival) {
    task = { destination: "arrival", priority: codes?.length === 0,
      label: codes ? codes.length ? arrivalReadinessAction(codes).label : "Check in guest"
        : checking && row.room_id ? "Review arrival" : reservationNextAction(row, true, today) };
  }
  const flag = overdue ? 0 : arrival && issues.length ? 1 : due && issues.length ? 2
    : row.status === "pending" && row.check_in.slice(0, 10) <= today && issues.length ? 3 : null;
  const note = due ? (overdue ? "Overdue checkout" : "Checkout due") :
    arrival && canOperate && checking ? "Checking requirements…" :
    issues[0] ?? (codes ? "Ready for check-in" : arrival && canOperate ? "Check readiness on opening" : "");
  return { row, task, issues, note, firstBlocker: codes?.[0], flag, due, overdue, inHouse, arrival, checking };
}
