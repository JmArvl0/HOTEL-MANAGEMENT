"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BedDouble, CalendarDays, ChevronDown, RefreshCw, Users } from "lucide-react";
import { HoldCountdown } from "@/components/booking/hold-countdown";
import { PaymentJourney } from "@/components/booking/payment-journey";
import { Modal } from "@/components/ui/Modal";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { SideSlip } from "@/components/ui/modal-parts";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import "./hold-tickets.css";

export type HoldTicket = {
  token: string;
  rooms?: number;
  roomType: string;
  roomNumber: string | null;
  dates: string;
  expiresAt: string;
  expiryLabel: string;
  guests?: number;
  total?: number;
  deposit?: number;
  photo?: string;
  illustrativePhoto?: boolean;
  preferences?: string[];
};

function Cover({ hold }: { hold: HoldTicket }) {
  return <div className="ht-cover">{hold.photo ? <>
    <Image src={hold.photo} alt="" fill sizes="(max-width: 700px) 96vw, 560px" unoptimized={roomPhotoNeedsDirectUrl(hold.photo)} />
    {hold.illustrativePhoto && <span>Illustrative photo</span>}
  </> : <BedDouble size={40} aria-hidden />}</div>;
}

function HoldDetails({ hold, close }: { hold: HoldTicket; close: () => void }) {
  return <Modal isOpen title="Booking details" description={hold.roomType} onClose={close}
    footer={<Link className="btn btn-accent" href={"/booking/review/" + hold.token}>Resume booking <ArrowRight size={16} aria-hidden /></Link>}>
    <div className="ht-details">
      <dl>
        <div><dt>Stay</dt><dd>{hold.dates}</dd></div>
        {hold.roomNumber && <div><dt>Selected room</dt><dd>{hold.roomNumber}</dd></div>}
        {!!hold.guests && <div><dt>Guests</dt><dd>{hold.guests}</dd></div>}
        <div><dt>Held until</dt><dd>{hold.expiryLabel} · Hotel time</dd></div>
        {hold.total != null && <div><dt>Stay total</dt><dd>{formatPeso(hold.total)}</dd></div>}
        {hold.deposit != null && <div><dt>Required deposit</dt><dd>{formatPeso(hold.deposit)}</dd></div>}
        {hold.total != null && hold.deposit != null && <div><dt>Balance after deposit</dt><dd>{formatPeso(hold.total - hold.deposit)}</dd></div>}
      </dl>
      <p>{Number(hold.rooms) > 1 ? "One payment confirms all rooms. Releasing this hold releases them together." : "Payment must be verified to confirm your stay."}</p>
    </div>
  </Modal>;
}

export function ActiveBookingHolds({ holds, featured = false }: { holds: HoldTicket[]; featured?: boolean }) {
  const router = useRouter();
  const dialogs = useActionDialogs();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [removed, setRemoved] = useState<string[]>([]);
  const [selected, select] = useState<string>();
  const [details, showDetails] = useState<string>();
  const submitting = useRef(false);
  const visible = holds.filter(hold => !removed.includes(hold.token));
  const hold = visible.find(item => item.token === selected) ?? visible[0];

  useEffect(() => {
    const active = holds.filter(item => !removed.includes(item.token));
    if (!active.length) return;
    const soonest = Math.min(...active.map(item => Date.parse(item.expiresAt)));
    const expire = () => {
      const elapsed = active.filter(item => !(Date.parse(item.expiresAt) > Date.now()));
      if (!elapsed.length) return;
      setRemoved(tokens => [...tokens, ...elapsed.map(item => item.token)]);
      router.refresh();
    };
    const timer = window.setTimeout(expire, Math.max(0, soonest - Date.now()) + 30);
    document.addEventListener("visibilitychange", expire);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [holds, removed, router]);

  async function release(ticket: HoldTicket) {
    if (submitting.current) return;
    const group = Number(ticket.rooms) > 1;
    const confirmed = await dialogs.askConfirm({
      title: group ? `Release all ${ticket.rooms} rooms?` : "Release this room hold?",
      message: group ? "All rooms will become available to other guests. You’ll need to check availability again." : "Other guests can book the room. You’ll need to check availability again.",
      aside: <SideSlip title={ticket.roomType} sub={ticket.dates} lines={[
        { label: group ? `${ticket.rooms} rooms` : "1 room", value: "On hold", hot: true },
        { label: "Held until", value: ticket.expiryLabel },
      ]} />,
      confirmText: "Release hold",
      cancelText: "Keep hold",
      variant: "danger",
    });
    if (!confirmed || submitting.current) return;
    if (Date.parse(ticket.expiresAt) <= Date.now()) { router.refresh(); return; }
    submitting.current = true;
    setBusy(ticket.token);
    setError("");
    try {
      const response = await fetchPublic("/api/booking/holds/" + encodeURIComponent(ticket.token), { method: "DELETE" });
      if (!response.ok) {
        const body = await readResponse(response).catch(() => ({}));
        setError(userMessage(body.error, "We couldn’t verify the release. Refresh to check the hold."));
        if (response.status === 409) router.refresh();
        return;
      }
      setRemoved(tokens => [...tokens, ticket.token]);
      router.refresh();
    } catch {
      setError("We couldn’t verify the release. Refresh to check the hold.");
    } finally {
      setBusy(null);
      submitting.current = false;
    }
  }

  if (!hold) return null;
  return <section className="ht-holds" aria-label="Bookings in progress" data-featured={featured || undefined}>
    <h2>Bookings in progress</h2>
    <article key={hold.token} className="ht-ticket" aria-label="Booking in progress">
      <div className="ht-stay">
        <Cover hold={hold} />
        <div className="ht-stay-copy">
          <div>
            <h3>{hold.roomType}</h3>
            <div className="ht-meta">
              <span><CalendarDays size={15} aria-hidden />{hold.dates}</span>
              {!!hold.guests && <span><Users size={15} aria-hidden />{hold.guests} guest{hold.guests === 1 ? "" : "s"}</span>}
              {hold.roomNumber && <span>Selected room {hold.roomNumber}</span>}
            </div>
          </div>
          {hold.deposit != null && <div className="ht-deposit">Deposit<strong>{formatPeso(hold.deposit)}</strong></div>}
        </div>
      </div>
      <div className="ht-action">
        <div className="ht-clock">
          <HoldCountdown expiresAt={hold.expiresAt} />
          <div>
            <strong>{Number(hold.rooms) > 1 ? hold.rooms + " rooms on hold" : "Room on hold"}</strong>
            <span>Until <time dateTime={hold.expiresAt}>{hold.expiryLabel}</time> · Hotel time</span>
          </div>
        </div>
        <PaymentJourney step="held" />
        <p>Complete payment to confirm your stay.</p>
        <div className="ht-actions">
          <Link className="btn btn-accent" aria-disabled={!!busy || undefined} onClick={e => { if (busy) e.preventDefault(); }}
            href={"/booking/review/" + hold.token}>Resume booking <ArrowRight size={16} aria-hidden /></Link>
          <button type="button" className="btn btn-soft" disabled={!!busy} onClick={() => showDetails(hold.token)}>Details</button>
          <button type="button" className="ht-release" disabled={!!busy} onClick={() => void release(hold)}>
            {busy === hold.token ? "Releasing…" : "Release hold"}
          </button>
        </div>
        {!!hold.preferences?.length && <details>
          <summary>Saved preferences <ChevronDown size={16} aria-hidden /></summary>
          <ul>{hold.preferences.map((preference, index) => <li key={index}>{preference}</li>)}</ul>
          <p>Sent to the hotel after confirmation. Subject to availability.</p>
        </details>}
      </div>
    </article>
    {visible.length > 1 && <div role="group" aria-label="Select booking" className="ht-pick">
      {visible.map(item => <button type="button" key={item.token} disabled={!!busy} aria-pressed={item.token === hold.token}
        onClick={() => { select(item.token); setError(""); }}>
        <strong>{item.roomType}</strong><span>{item.dates}</span><span>Until {item.expiryLabel}</span>
      </button>)}
    </div>}
    {error && <p role="alert">{error} <button type="button" className="btn btn-soft" onClick={() => router.refresh()}><RefreshCw size={16} aria-hidden />Refresh</button></p>}
    {details === hold.token && <HoldDetails hold={hold} close={() => showDetails(undefined)} />}
    {dialogs.view}
  </section>;
}
