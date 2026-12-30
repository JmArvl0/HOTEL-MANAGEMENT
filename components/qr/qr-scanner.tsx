"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Camera, CameraOff, CircleAlert, ImageUp, QrCode, RefreshCw, ScanLine, ShieldCheck } from "lucide-react";
import { qrTokenFromInput } from "@/lib/qr/input";
import { useQrCamera } from "@/components/qr/use-qr-camera";
import { formatStayDate } from "@/lib/format";
import { Modal } from "@/components/ui/Modal";
import "./qr-scanner.css";

// The dashboard and phone placard link share one role-aware result. The
// server verifies each scan before returning allowed actions and details.

interface ResolvedReservation {
  id: string;
  guestName?: string;
  confirmationNumber: string | null;
  status: string;
  checkIn: string;
  checkOut: string;
  roomType: string;
  roomId?: string | null;
  roomNumber?: string | null;
  paymentStatus?: string;
}

interface ResolveResponse {
  result: "authorized" | "invalid" | "expired" | "revoked" | "unauthorized" | "ineligible" | "unavailable";
  message: string;
  resourceType?: "reservation" | "room";
  action?: string;
  reservationId?: string;
  reservation?: ResolvedReservation;
  room?: { id?: string; number: string; floor?: number; type?: string; status?: string; housekeeping?: string };
  openTasks?: number;
  openOrders?: number;
  tasks?: { id: string; status: string }[];
  orders?: { id: string; status: string }[];
  dueAssets?: { id: string; name: string; nextServiceDate: string | null }[];
  currentStay?: { guestName: string; checkIn: string; checkOut: string } | null;
}

const errors = {
  invalid: "Code not recognized",
  expired: "Code expired",
  revoked: "Code replaced",
  unauthorized: "Access restricted",
  ineligible: "Check-in unavailable",
  unavailable: "Couldn’t check the code",
};

type OpenScan = (action: string, reservationId?: string, roomNumber?: string) => void;
const human = (text: string) => text.replaceAll("_", " ").replace(/^./, first => first.toUpperCase());
function stayDates(stay: { checkIn: string; checkOut: string }) {
  return formatStayDate(stay.checkIn) + " – " + formatStayDate(stay.checkOut);
}

function ScanResult({ outcome, onCta, reset, standalone, canReviewArrival }: { outcome: ResolveResponse; onCta: OpenScan; reset: () => void; standalone?: boolean; canReviewArrival?: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  const Heading = standalone ? "h2" : "h3";
  useEffect(() => { title.current?.focus(); }, [outcome]);
  if (outcome.result !== "authorized") return <section className="scan-response scan-failed">
    <CircleAlert size={30} aria-hidden />
    <Heading ref={title} tabIndex={-1}>{errors[outcome.result] ?? errors.invalid}</Heading>
    <p role="alert">{outcome.message}</p>
    <button type="button" className="scan-button" onClick={reset}>Try another code</button>
  </section>;

  const { room, reservation, action, currentStay, openTasks, openOrders, dueAssets } = outcome;
  const reviewArrival = canReviewArrival && !standalone && action === "check_in" && reservation?.status === "confirmed";
  const destination = reviewArrival ? "Review check-in"
    : action === "check_in" && reservation && !standalone ? "Open reservation"
    : action === "reservation" && reservation ? "View my reservation"
    : action === "guest_request" && outcome.reservationId ? "Request service"
    : action === "room_tasks" && room ? `Open Room ${room.number} tasks`
    : action === "work_orders" && room ? `Open Room ${room.number} orders` : null;
  return <section className="scan-response">
    <span className="scan-verified"><ShieldCheck size={17} aria-hidden />Code verified</span>
    <Heading ref={title} tabIndex={-1}>{room ? "Room " + room.number : reservation?.guestName || (action === "reservation" ? "Your reservation" : "Reservation")}</Heading>
    {reservation && <>
      <dl>
        {reservation.confirmationNumber && <div><dt>Confirmation</dt><dd>{reservation.confirmationNumber}</dd></div>}
        <div><dt>Stay</dt><dd>{stayDates(reservation)}</dd></div>
        <div><dt>Status</dt><dd>{human(reservation.status)}</dd></div>
        <div><dt>Room type</dt><dd>{reservation.roomType}</dd></div>
        {action === "check_in" && <div><dt>Room</dt><dd>{reservation.roomNumber || "Not assigned"}</dd></div>}
        {reservation.paymentStatus && <div><dt>Payment</dt><dd>{human(reservation.paymentStatus)}</dd></div>}
      </dl>
      {reviewArrival && <p>Check ID, deposit and room readiness before check-in.</p>}
    </>}
    {room && action !== "guest_request" && <dl>
      {room.floor != null && <div><dt>Floor</dt><dd>{room.floor}</dd></div>}
      {room.type && <div><dt>Type</dt><dd>{room.type}</dd></div>}
      {room.status && <div><dt>Room status</dt><dd>{human(room.status)}</dd></div>}
      {room.housekeeping && <div><dt>Housekeeping</dt><dd>{human(room.housekeeping)}</dd></div>}
      {openTasks != null && <div><dt>Open tasks</dt><dd>{openTasks}</dd></div>}
      {openOrders != null && <div><dt>Open work orders</dt><dd>{openOrders}</dd></div>}
      {dueAssets?.map(asset => <div key={asset.id}><dt>{asset.name}</dt>
        <dd>{asset.nextServiceDate ? "Due " + formatStayDate(asset.nextServiceDate) : "No service date"}</dd></div>)}
      {currentStay && <>
        <div><dt>Current guest</dt><dd>{currentStay.guestName}</dd></div>
        <div><dt>Stay</dt><dd>{stayDates(currentStay)}</dd></div>
      </>}
    </dl>}
    <div className="scan-actions">
      {destination && action && <button type="button" className="scan-button scan-primary" onClick={() => onCta(reviewArrival ? "review_arrival" : action, reservation?.id ?? outcome.reservationId, room?.number)}>
        {destination}<ArrowRight size={17} aria-hidden /></button>}
      {room?.id && action !== "guest_request" && <a className="scan-button" href={"/qr-placard/" + encodeURIComponent(room.id)} target="_blank" rel="noopener noreferrer">
        <QrCode size={17} aria-hidden />View placard<span className="sr-only"> in a new tab</span></a>}
      {(action === "room_summary" || (standalone && action === "check_in")) &&
        <button type="button" className="scan-button scan-primary" onClick={() => onCta(action, undefined, room?.number)}>Done</button>}
      <button type="button" className="scan-button" onClick={reset}><RefreshCw size={16} aria-hidden />Scan another code</button>
    </div>
  </section>;
}

type ScannerProps = { onCta: OpenScan; initialToken?: string | null } & (
  { standalone: true; onClose?: never } | { standalone?: false; onClose: () => void; canReviewArrival?: boolean }
);

export function QrScannerModal(props: ScannerProps) {
  const { onClose, onCta, standalone, initialToken } = props;
  const resolvingRef = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const [resolving, setResolving] = useState(Boolean(initialToken));
  const [outcome, setOutcome] = useState<ResolveResponse | null>(null);

  const resolveToken = useCallback(async (token: string) => {
    if (resolvingRef.current) return;
    setActive(false);
    if (!token) {
      setResolving(false);
      setOutcome({ result: "invalid", message: "Enter a HAVEN code or a room placard link." });
      return;
    }
    resolvingRef.current = true;
    setResolving(true);
    setOutcome(null);
    try {
      const response = await fetchPublic("/api/qr/resolve", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token })
      });
      const body = await readResponse(response);
      if (response.ok && body.result === "authorized") {
        setManualToken("");
        setOutcome(body);
      } else {
        setOutcome({
          result: Object.hasOwn(errors, body.result) ? body.result : "unavailable",
          message: body.code === "CLIENT_TRANSPORT_UNCONFIRMED" ? "Check your connection and try again." :
            body.error ?? body.message ?? "Please try again."
        });
      }
    } catch {
      setOutcome({ result: "unavailable", message: "Check your connection and try again." });
    } finally { resolvingRef.current = false; setResolving(false); }
  }, []);
  useEffect(() => {
    if (!initialToken) return;
    // One resolution per opening, even when Strict Mode probes the effect.
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return resolveToken(qrTokenFromInput(initialToken)); });
    return () => { cancelled = true; };
  }, [initialToken, resolveToken]);
  const { videoRef, status, error, retry, readFile } = useQrCamera({ active, onCode: resolveToken });
  const working = resolving || status === "reading";
  const scanning = status === "scanning" || status === "starting";
  const reset = () => {
    setOutcome(null);
    requestAnimationFrame(() => start.current?.focus());
  };

  const content = <div className="scan-layout" data-result={!!outcome}>
      <div className="scan-entry">
        <div className="scan-lens">
          <video ref={videoRef} hidden={status !== "scanning"} muted playsInline aria-label="QR camera" />
          {scanning && <div className="scan-live">
            <span role="status">{status === "starting" ? "Opening camera…" : "Scanning…"}</span>
            <button type="button" className="scan-button" onClick={() => setActive(false)}><CameraOff size={16} aria-hidden />Stop</button>
          </div>}
          <div className="scan-guide" aria-hidden><i/><i/><i/><i/></div>
          {!scanning && <div className="scan-start">
            <ScanLine size={29} aria-hidden/>
            <button ref={start} type="button" className="scan-button" disabled={working}
              onClick={() => { setOutcome(null); if (active) retry(); else setActive(true); }}>
              <Camera size={17} aria-hidden/>{error ? "Try again" : "Start camera"}
            </button>
          </div>}
        </div>
        <div role="status" aria-live="polite" className="scan-caption">
          {working ? resolving ? "Checking code…" : "Reading image…" : error && !outcome ? error :
            scanning ? "Fit the whole QR inside the frame." : "Scan a room placard or a guest’s check-in pass."}
        </div>
      </div>
      <div className="scan-desk">
        {outcome ? <ScanResult canReviewArrival={!props.standalone && props.canReviewArrival} outcome={outcome} standalone={standalone} onCta={onCta} reset={reset}/> : <>
          <input type="file" hidden accept="image/png,image/jpeg,image/webp" ref={fileInput} aria-label="QR image"
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file && !working) void readFile(file);
            }} />
          <button type="button" className="scan-button" disabled={working} onClick={() => fileInput.current?.click()}>
            <ImageUp size={18} aria-hidden/>Read a QR image</button>
          <div className="scan-divider">or</div>
          <form onSubmit={event => { event.preventDefault(); if (!working) void resolveToken(qrTokenFromInput(manualToken)); }}>
            <label htmlFor="qr-manual-input">QR / Check-in code</label>
            <input id="qr-manual-input" value={manualToken} onChange={event => setManualToken(event.target.value)}
              required maxLength={2048} autoComplete="off" spellCheck={false} disabled={working} placeholder="Enter code or room link" />
            <button className="scan-button scan-primary" type="submit" disabled={!manualToken.trim() || working}>
              {resolving ? "Checking…" : "Check code"}<ArrowRight size={17} aria-hidden/>
            </button>
          </form>
          <p className="scan-privacy"><ShieldCheck size={17} aria-hidden/>Images and video stay on this device.</p>
        </>}
      </div>
    </div>;
  if (standalone) return <section className="stay-scan scan-standalone" aria-labelledby="scan-title">
    <h1 id="scan-title">Scan QR</h1>
    {content}
  </section>;
  return <Modal isOpen onClose={onClose} className="stay-scan" size="lg" title="Scan a HAVEN QR code" confirmDiscard={false}>
    {content}
  </Modal>;
}
