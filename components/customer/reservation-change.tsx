"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CalendarCheck, CheckCircle2, Clock3, Info, MessageSquareText } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { formatPeso } from "@/lib/format";
import type { ChangeRate, ChangeStay } from "@/lib/change-stay";
import { ChangePrice, ChangeTimeline, StayComparison, stayDates } from "@/components/shared/stay-change";
import "./reservation-change.css";

export type BookingChange = {
  id: string;
  status: string;
  executionStatus: string;
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  requestedRoomType: string | null;
  reason: string;
  createdAt: string;
  original?: ChangeStay;
  nightlyRates?: ChangeRate[];
  reviewedAt?: string | null;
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

export function ChangeNotice({ request, show }: { request: BookingChange; show: () => void }) {
  const Icon = request.status === "approved" ? CalendarCheck : Clock3;
  const dates = stayDates({ checkIn: request.requestedCheckIn, checkOut: request.requestedCheckOut });
  const proposal = [request.requestedRoomType, dates, request.total != null && "Quote " + formatPeso(request.total)].filter(Boolean).join(" · ");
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

export function ChangeDetails({ request, current, close, timeZone }: { request: BookingChange; current?: ChangeStay; timeZone?: string; close: () => void }) {
  const updated = request.status === "executed";
  const Icon = updated ? CheckCircle2 : request.status === "approved" ? CalendarCheck : current ? Clock3 : Info;
  const previous = request.original ?? current;
  const roomType = request.requestedRoomType || previous?.roomType;
  const requested = {
    checkIn: request.requestedCheckIn || previous?.checkIn, checkOut: request.requestedCheckOut || previous?.checkOut,
    roomType, nightlyRates: request.nightlyRates,
    ...(current && roomType === current.roomType ? { photo: current.photo, illustrativePhoto: current.illustrativePhoto } : {}),
  };
  return <Modal isOpen title="Reservation change" size="lg" onClose={close} className="guest-change" footer={<ModalCloseButton />}>
    <section className="gc-stack">
      <div className="gc-status"><Icon size={18} aria-hidden="true" /><strong>{changeStatus(request)}</strong></div>
      {(requested.checkIn || requested.checkOut || requested.roomType) && <StayComparison current={previous} requested={requested} currentLabel={request.original ? "Stay at request" : "Current stay"} />}
      {current && <p>{request.status === "approved" ? "Front Desk is preparing your update. Your current dates and room type still apply." : "Keep your current booking until the hotel confirms the update."}</p>}
      <ChangePrice total={request.total} difference={request.difference} saved />
      <div className="gc-reason">
        <MessageSquareText size={16} aria-hidden="true" />
        <div><small>Your reason</small><p>{request.reason}</p></div>
      </div>
      <ChangeTimeline status={request.status} createdAt={request.createdAt} reviewedAt={request.reviewedAt} timeZone={timeZone}/>
    </section>
  </Modal>;
}
