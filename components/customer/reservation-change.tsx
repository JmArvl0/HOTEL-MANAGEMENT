"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CalendarCheck, CheckCircle2, Clock3, Info, MessageSquareText } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { formatHotelDateTime, formatPeso, formatStayDate } from "@/lib/format";
import "./reservation-change.css";

export type ChangeStay = { checkIn: string; checkOut: string; roomType: string };
export type BookingChange = {
  id: string;
  status: string;
  executionStatus: string;
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  requestedRoomType: string | null;
  reason: string;
  createdAt: string;
  total?: number | null;
  difference?: number | null;
};

const states: Record<string, string> = {
  pending: "Change request under review",
  approved: "Change approved · Update in progress",
  executed: "Change completed",
  rejected: "Change request declined",
  cancelled: "Change request withdrawn",
};

export function changeStatus(request: BookingChange) {
  return states[request.status] ?? request.status.replaceAll("_", " ");
}

function differenceLabel(amount: number) {
  return amount === 0 ? "No change" : formatPeso(Math.abs(amount)) + (amount > 0 ? " more" : " less");
}

export function ChangePrice({ currentTotal, total, difference, nights, saved = false }: {
  currentTotal?: number;
  total?: number | null;
  difference?: number | null;
  nights?: number;
  saved?: boolean;
}) {
  if (total == null && difference == null) return null;
  return <dl className="gc-price">
    {currentTotal != null && <div><dt>Current price</dt><dd>{formatPeso(currentTotal)}</dd></div>}
    {total != null && <div><dt>{saved ? "Quoted total" : "New total"}{nights ? " · " + nights + (nights === 1 ? " night" : " nights") : ""}</dt><dd>{formatPeso(total)}</dd></div>}
    {difference != null && <div><dt>Difference</dt><dd>{differenceLabel(difference)}</dd></div>}
  </dl>;
}

export function StayComparison({ current, requested }: {
  current?: ChangeStay;
  requested: { checkIn: string | null; checkOut: string | null; roomType: string | null };
}) {
  const stay = (value: typeof requested, label: string) => <div>
    <small>{label}</small>
    {value.roomType && <strong>{value.roomType}</strong>}
    {value.checkIn && value.checkOut ? <span>{formatStayDate(value.checkIn)} – {formatStayDate(value.checkOut)}</span>
      : value.checkIn ? <span>Check-in {formatStayDate(value.checkIn)}</span>
      : value.checkOut && <span>Checkout {formatStayDate(value.checkOut)}</span>}
  </div>;
  return <div className="gc-stays">
    {current && <>{stay(current, "Current")}<ArrowRight size={17} aria-hidden="true" /></>}
    {stay(requested, "Requested")}
  </div>;
}

export function ChangeNotice({ request, show }: { request: BookingChange; show: () => void }) {
  const Icon = request.status === "approved" ? CalendarCheck : Clock3;
  const dates = request.requestedCheckIn && request.requestedCheckOut
    ? formatStayDate(request.requestedCheckIn) + " – " + formatStayDate(request.requestedCheckOut)
    : null;
  const proposal = [request.requestedRoomType, dates, request.total != null && formatPeso(request.total)].filter(Boolean).join(" · ");
  return <section className="gc-notice" aria-label="Reservation change request status">
    <Icon size={21} aria-hidden="true" />
    <div>
      <h2><span role="status">{changeStatus(request)}</span></h2>
      {proposal && <p>Requested · {proposal}</p>}
      <p>Your current booking stays in place until the update is complete.</p>
    </div>
    <button type="button" className="gc-link" aria-haspopup="dialog" onClick={show}>View request <ArrowRight size={16} aria-hidden="true" /></button>
  </section>;
}

/** Change notifications link to #change-{id}, including requests now filed in the folio history. */
export function useChangeDetails(requests: BookingChange[]) {
  const [id, select] = useState<string | null>(null);
  useEffect(() => {
    function followLink() {
      const hash = window.location.hash;
      select(hash.startsWith("#change-") ? hash.slice(8) : null);
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, []);
  const close = () => {
    if (id && window.location.hash === "#change-" + id) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    select(null);
  };
  return { selected: requests.find(item => item.id === id), select, close };
}

export function ChangeDetails({ request, current, close }: { request: BookingChange; current?: ChangeStay; close: () => void }) {
  const updated = request.status === "executed";
  const Icon = updated ? CheckCircle2 : request.status === "approved" ? CalendarCheck : current ? Clock3 : Info;
  const requested = { checkIn: request.requestedCheckIn, checkOut: request.requestedCheckOut, roomType: request.requestedRoomType };
  return <Modal isOpen title="Reservation change" onClose={close} className="guest-change" footer={<ModalCloseButton />}>
    <section className="gc-stack">
      <div className="gc-status"><Icon size={18} aria-hidden="true" /><strong>{changeStatus(request)}</strong></div>
      {(requested.checkIn || requested.checkOut || requested.roomType) && <StayComparison current={current} requested={requested} />}
      {current && <p>{request.status === "approved" ? "Front Desk is preparing your update. Your current dates and room type still apply." : "Keep your current booking until the hotel confirms the update."}</p>}
      <ChangePrice total={request.total} difference={request.difference} saved />
      <div className="gc-reason">
        <MessageSquareText size={16} aria-hidden="true" />
        <div><small>Submitted {formatHotelDateTime(request.createdAt)}</small><p>{request.reason}</p></div>
      </div>
    </section>
  </Modal>;
}
