import {
  ArrowLeftRight, BedDouble, CalendarCheck, CalendarClock, CalendarX2, ClipboardCheck, DoorClosed, DoorOpen,
  FileText, IdCard, ReceiptText, RotateCcw, Wallet, type LucideIcon,
} from "lucide-react";
import { formatHotelDateTime, formatPeso, formatStayDate, HOTEL_TIME_ZONE } from "@/lib/format";
import { receiptEligible } from "@/lib/receipt";
import type { RoomNight } from "@/lib/room-nights";
import type { RecordItem } from "@/lib/types";

export type ActivityGroup = "Stay" | "Rooms" | "Folio";
type Evidence = {
  id: string;
  title: string;
  group: ActivityGroup;
  icon: LucideIcon;
  note?: string;
  status?: string;
  facts: [string, string][];
  amount?: string;
  amountLabel?: string;
  receipt?: string;
  request?: string;
  related?: { id: string; label: string };
  transfer?: [string, string];
};
export type Activity = Evidence & {
  day: string; clock: string; at: string; stamp: string; search: string;
};

const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: HOTEL_TIME_ZONE, month: "2-digit", year: "numeric", day: "2-digit",
});
const clock = new Intl.DateTimeFormat("en-PH", { timeZone: HOTEL_TIME_ZONE, hour: "numeric", minute: "2-digit" });
const value = (v: unknown) => String(v ?? "").trim();
const label = (v: unknown) => value(v).replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
const amount = (v: unknown) => value(v) && Number.isFinite(Number(v)) ? formatPeso(Number(v)) : undefined;
const date = (v: unknown) => {
  const iso = value(v).slice(0, 10);
  return Number.isFinite(Date.parse(iso + "T00:00:00Z")) ? formatStayDate(iso) : "";
};
const stamp = (v: unknown) => v ? formatHotelDateTime(value(v)) : "";
const method = (v: unknown) => ["gcash", "manual_gcash"].includes(value(v)) ? "GCash" : v === "gateway_xendit" ? "Xendit" : label(v);

type ActivityData = {
  reservation: RecordItem;
  payments: RecordItem[];
  adjustments: RecordItem[];
  refunds: RecordItem[];
  charges: RecordItem[];
  changeRequests: RecordItem[];
  roomNights?: RoomNight[];
  staff?: {
    assignments: RecordItem[];
    documents: RecordItem[];
    closedAt?: string | null;
    turnover?: RecordItem | null;
  };
};

// Use recorded dates only. A business night has a date, not an arrival time.
// Amounts describe individual entries. The folio remains authoritative for totals.
export function stayActivity({ reservation, payments, charges, adjustments, refunds, changeRequests, roomNights, staff }: ActivityData) {
  const events: Activity[] = [];
  function add(when: unknown, entry: Evidence) {
    const at = value(when);
    if (!Number.isFinite(Date.parse(at))) return;
    const dateOnly = /^\d{4}-\d\d-\d\d$/.test(at);
    const localDay = dateOnly ? at : day.format(new Date(at));
    const time = dateOnly ? "" : clock.format(new Date(at));
    const full = dateOnly ? date(at) : stamp(at);
    const facts = entry.facts.filter(([, text]) => text);
    const search = [localDay, full, time, entry.title, entry.note, entry.amount, entry.status, ...facts.flat()]
      .join(" ").toLowerCase().replaceAll(",", "");
    events.push({ ...entry, at, clock: time, day: localDay, stamp: full, facts, search });
  }

  const room = value(reservation.room_type);
  const stayFacts: Evidence["facts"] = [
    ["Room type", room], ["Arrival", date(reservation.check_in)], ["Departure", date(reservation.check_out)],
    ["Guests", value(reservation.guests)],
  ];
  add(reservation.created_at, { id: "created", title: "Reservation created", group: "Stay", icon: CalendarCheck,
    note: label(reservation.source), facts: [["Booked via", label(reservation.source)], ...stayFacts] });
  add(reservation.checked_in_at, { id: "in", title: "Checked in", group: "Stay", icon: DoorOpen, note: room, facts: stayFacts });
  add(reservation.checked_out_at, { id: "out", title: "Checked out", group: "Stay", icon: DoorClosed, note: room, facts: stayFacts });
  if (staff) {
    add(reservation.identity_verified_at, { id: "verified", title: "Guest ID verified", group: "Stay", icon: IdCard,
      status: "Verified", facts: [["Guest", value(reservation.guest_name)]] });
    add(staff.closedAt, { id: "closed", title: reservation.status === "no_show" ? "Marked no-show" : "Reservation cancelled",
      group: "Stay", icon: CalendarX2, facts: [["Reason", value(reservation.cancellation_reason)], ...stayFacts] });
    add(staff.turnover?.completed_at, { id: "turnover", title: "Turnover completed", group: "Rooms", icon: ClipboardCheck,
      facts: [["Inspection", label(staff.turnover?.inspection_status)]] });

    // Only identify a transfer when a different room was released in the same operation.
    const released = new Map(staff.assignments.filter(r => r.released_at).map(r => [Date.parse(value(r.released_at)), r]));
    for (const row of staff.assignments) {
      const number = value(row.room_number);
      const previous = value(released.get(Date.parse(value(row.assigned_at)))?.room_number);
      const transfer = previous && number && previous !== number;
      const assigned = number ? "Room " + number : "Room assignment";
      add(row.assigned_at, {
        id: "room-" + row.id, group: "Rooms", icon: transfer ? ArrowLeftRight : BedDouble,
        title: transfer ? "Room transfer" : row.is_upgrade ? "Upgrade assigned" : "Room assigned",
        note: transfer ? "Room " + previous + " to " + number : assigned,
        transfer: transfer ? [previous, number] : undefined, status: label(row.status),
        facts: [["Room", number || value(row.room_id)], ["Upgrade", row.is_upgrade ? "Yes" : ""], ["From", date(row.check_in)],
          ["Until", date(row.check_out)], ["Released", stamp(row.released_at)], ["Reason", value(row.reason)]],
      });
      add(row.released_at, { id: "release-" + row.id, group: "Rooms", icon: DoorClosed, title: "Room released",
        note: assigned, facts: [["Room", number || value(row.room_id)], ["Assigned", stamp(row.assigned_at)]],
        related: row.assigned_at ? { id: "room-" + row.id, label: "View assignment" } : undefined });
    }
  }

  for (const row of changeRequests) {
    add(row.created_at, { id: "change-" + row.id, group: "Stay", icon: CalendarClock, title: "Change requested",
      note: value(row.requested_room_type), status: label(row.status), request: row.id,
      facts: [["Requested arrival", date(row.requested_check_in)], ["Requested departure", date(row.requested_check_out)],
        ["Room type", value(row.requested_room_type)], ["Reason", value(row.reason)], ["Reviewed", stamp(row.reviewed_at)]] });
  }

  const receipts = new Map(staff?.documents.filter(r => r.document_type === "receipt").map(r => [r.payment_id, r.document_number]));
  for (const row of payments) {
    const paid = row.status === "paid";
    const refund = row.purpose === "refund";
    const title = refund ? "Refund" : row.purpose === "reservation_deposit" ? "Deposit" : "Payment";
    const at = row.verified_at || row.reviewed_at;
    const facts: Evidence["facts"] = [["Method", method(row.method)], ["For", label(row.purpose)],
      ["Receipt", value(receipts.get(row.id))], ["Reference", value(row.reference)], ["Submitted", stamp(row.submitted_at)]];
    if (at && row.submitted_at && Date.parse(value(at)) !== Date.parse(value(row.submitted_at))) {
      add(row.submitted_at, { id: "submission-" + row.id, group: "Folio", icon: Wallet, title: title + " submitted",
        note: method(row.method), facts: facts.slice(0, 2), related: { id: "payment-" + row.id, label: "View outcome" } });
    }
    add(at || row.submitted_at || row.created_at, { id: "payment-" + row.id, group: "Folio", icon: Wallet,
      title: paid && at ? title + (refund ? " recorded" : " confirmed") : title + (row.submitted_at && !at ? " submitted" : " record"),
      note: method(row.method), amount: amount(row.amount), status: label(row.status),
      amountLabel: refund ? "Refund" : paid ? "Amount paid" : "Amount",
      receipt: receiptEligible({ status: value(row.status), purpose: value(row.purpose) }) ? row.id : undefined, facts });
  }
  for (const row of refunds) {
    add(row.processed_at || row.created_at, { id: "refund-" + row.id, group: "Folio", icon: RotateCcw, title: "Refund request",
      status: label(row.status), amount: amount(row.eligible_amount), amountLabel: "Eligible amount",
      facts: [["Requested", stamp(row.created_at)], ["Reason", value(row.reason)], ["Reference", value(row.reference)]] });
  }
  for (const night of roomNights ?? []) {
    add(night.date, { id: "night-" + night.date, group: "Folio", icon: BedDouble, title: "Room night",
      amount: amount(night.amount), amountLabel: "Included in stay total", facts: [["Business date", date(night.date)]] });
  }
  const corrections = new Map(adjustments.map(row => [row.source_charge_id, row.id]));
  for (const row of charges) {
    const correction = corrections.get(row.id);
    add(row.created_at, { id: "charge-" + row.id, group: "Folio", icon: ReceiptText,
      title: value(row.description) || "Hotel charge", note: label(row.category), status: label(row.status),
      amount: amount(row.amount), amountLabel: "Original amount", facts: [["Category", label(row.category)]],
      related: correction ? { id: "adjustment-" + correction, label: "View correction" } : undefined });
  }
  for (const row of adjustments) {
    add(row.created_at, { id: "adjustment-" + row.id, group: "Folio", icon: FileText,
      title: label(row.transaction_type) || "Folio adjustment", note: label(row.direction),
      amount: amount(row.amount), amountLabel: label(row.direction), facts: [["Reason", value(row.reason)]],
      related: row.source_charge_id ? { id: "charge-" + row.source_charge_id, label: "Original charge" } : undefined });
  }
  return events.sort((a, b) => b.day.localeCompare(a.day) || Number(!!b.clock) - Number(!!a.clock) || Date.parse(b.at) - Date.parse(a.at));
}
