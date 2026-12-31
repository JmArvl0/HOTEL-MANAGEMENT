"use client";

import { useState } from "react";
import { CalendarCheck, ChevronDown } from "lucide-react";
import { ChangePrice, ChangeTimeline, StayComparison, stayDates } from "@/components/shared/stay-change";
import styles from "@/components/shared/stay-change.module.css";
import { changeAmount, changeRates, changeText, originalStay } from "@/lib/change-stay";
import { formatHotelDateTime } from "@/lib/format";
import type { RecordItem } from "@/lib/types";

const states: Record<string, string> = {
  pending: "Under review", approved: "Awaiting Front Desk", executed: "Updated", rejected: "Declined", cancelled: "Withdrawn",
};

function StaffChange({ request, reservation }: { request: RecordItem; reservation: RecordItem }) {
  const [open, setOpen] = useState(false);
  const status = changeText(request.status) ?? "";
  const created = changeText(request.created_at);
  const original = originalStay(request);
  // A completed booking may have changed again since the request.
  const before = original ?? (status === "pending" || status === "approved" ? {
    checkIn: changeText(reservation.check_in), checkOut: changeText(reservation.check_out), roomType: changeText(reservation.room_type),
  } : undefined);
  const requested = {
    checkIn: changeText(request.requested_check_in) || before?.checkIn,
    checkOut: changeText(request.requested_check_out) || before?.checkOut,
    roomType: changeText(request.requested_room_type) || before?.roomType,
  };
  const summary = [requested.roomType, stayDates(requested)].filter(Boolean).join(" · ");
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>
      <span><strong>{summary || "Reservation change"}</strong>
        {created && <small>Requested {formatHotelDateTime(created)}</small>}
      </span>
      <span>{states[status] ?? (status.replaceAll("_", " ") || "Status unavailable")}</span>
      <ChevronDown size={17} aria-hidden/>
    </summary>
    {open && <div className={styles.detail}>
      {changeText(request.reason) && <p><strong>Reason</strong><br/>{changeText(request.reason)}</p>}
      {summary && <StayComparison current={before} currentLabel={original ? "Stay at request" : "Current stay"}
        requested={{ ...requested, nightlyRates: changeRates(request.quoted_rates) }} />}
      <ChangePrice total={changeAmount(request.calculated_total)} difference={changeAmount(request.payment_difference)} saved/>
      <ChangeTimeline status={status} createdAt={created} reviewedAt={changeText(request.reviewed_at)}/>
    </div>}
  </details>;
}

export function StaffChangeRequests({ requests, reservation }: { requests: RecordItem[]; reservation: RecordItem }) {
  if (!requests.length) return null;
  return <section className={styles.list} aria-label="Guest change requests">
    <h3><CalendarCheck size={17} aria-hidden/>Guest change requests</h3>
    {requests.map(request => <StaffChange key={request.id} request={request} reservation={reservation}/>)}
  </section>;
}
