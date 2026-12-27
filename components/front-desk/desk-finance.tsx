import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Banknote, BedDouble, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Clock3, CreditCard, DoorOpen, FileText, Landmark, LogOut, Plus, ReceiptText, RefreshCw, Smartphone, Users, Wallet } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import ReservationPartyPanel from "@/components/manager/reservation-party-panel";
import { fmtDate, nights } from "@/components/manager/manager-dashboard-shared";
import type { RecordItem } from "@/lib/types";
import { formatStayDate, initials } from "@/lib/format";
import { roomPhotosFor } from "@/lib/room-images";
import { bookedPromo } from "@/lib/promo-codes";
import "./desk-finance.css";
import "./departure.css";

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export function folioAmount(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value.trim()))) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function deskMoney(value: unknown) {
  const amount = folioAmount(value);
  return amount === null ? "—" : currency.format(amount);
}

export function TenderIcon({ method }: { method: string }) {
  const Icon = method === "cash" ? Banknote : method === "card" ? CreditCard
    : method === "bank_transfer" ? Landmark : method === "gcash" ? Smartphone : Wallet;
  return <Icon size={18} aria-hidden="true" />;
}

export function DeskSheet({ busy, className = "", ...props }: Pick<ComponentProps<typeof Modal>,
  "title" | "titleSuffix" | "headerBrand" | "description" | "onClose" | "children" | "footer" | "className" | "aside" | "initialFocusRef" | "confirmDiscard"> & { busy: boolean }) {
  return <Modal {...props} isOpen className={`desk-sheet ${className}`.trim()} closeOnOverlayClick={false}
    showCloseButton={!busy} onClose={() => { if (!busy) props.onClose(); }} />;
}

type FolioProps = { invoice: RecordItem | null; reservation: RecordItem };

export function FolioSummary({ invoice, reservation, children, compact }: FolioProps & { children?: ReactNode; compact?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const balance = folioAmount(invoice?.balance);
  const promo = bookedPromo(reservation);
  const settled = balance === 0;
  const Icon = settled ? CheckCircle2 : CircleAlert;
  const title = balance === null ? "Balance unavailable" : !settled ? "Balance due" : folioAmount(invoice?.credit_balance) === 0 ? "Settled" : "No amount due";
  return (
    <section className="desk-summary" aria-label="Folio summary" data-expanded={compact ? expanded : undefined}>
      <div className="desk-balance">
        <span data-settled={settled}><Icon size={17} aria-hidden="true" />{title}</span>
        <strong>{deskMoney(balance)}</strong>
        {compact && <button type="button" className="desk-breakdown" aria-label="Folio breakdown" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}><ChevronDown size={18} /></button>}
      </div>
      <dl>
        <div><dt>Folio total</dt><dd>{deskMoney(invoice?.amount)}</dd></div>
        <div><dt>Applied payments</dt><dd>{deskMoney(invoice?.paid)}</dd></div>
        <div><dt>Folio credit</dt><dd>{deskMoney(invoice?.credit_balance)}</dd></div>
      </dl>
      <div className="desk-baseline">Original stay {deskMoney(reservation.total)}{promo && ` after promo ${promo.code} (−${deskMoney(promo.discount)})`} · Required deposit {deskMoney(reservation.deposit_required)}</div>
      {children}
    </section>
  );
}

export function DeskTotals({ rows, label, value }: {
  rows: [string, ReactNode][]; label: string; value: string;
}) {
  return <dl className="desk-totals">
    {rows.map(([key, amount]) => <div key={key}><dt>{key}</dt><dd>{amount}</dd></div>)}
    <div aria-live="polite"><dt>{label}</dt><dd>{value}</dd></div>
  </dl>;
}

type DepartureProps = FolioProps & {
  queue?: ReactNode;
  tools?: ReactNode;
  charges?: RecordItem[];
  busy: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onCollect?: () => void;
  onDetails?: () => void;
  onLateCheckout?: () => void;
  onPostCharge?: () => void;
  onStatement?: () => void;
  onConfirm: () => void;
};

function ReleaseRoom({ guest, room, assigned, credit, busy, onConfirm }: {
  guest: string; room: string; assigned: boolean; credit: number | null;
  busy: boolean; onConfirm: () => void;
}) {
  const [left, setLeft] = useState<boolean | null>(null);
  const check = useRef<HTMLInputElement>(null);
  function close() { setLeft(null); }
  return <>
    <button type="button" className="btn desk-primary" disabled={busy} aria-haspopup="dialog" onClick={() => setLeft(false)}>
      {busy ? "Please wait…" : "Confirm checkout"} <ArrowRight size={17} />
    </button>
    {left !== null && <DeskSheet title="Confirm check-out" className="desk-transaction" busy={busy} initialFocusRef={check}
    confirmDiscard={false} onClose={close}
    footer={<div className="desk-actions">
      <button type="button" className="btn btn-soft" disabled={busy} onClick={close}>Back</button>
      <button type="button" className="btn desk-primary" disabled={!left || busy} onClick={() => { close(); onConfirm(); }}>
        {assigned ? `Release ${room.toLowerCase()}` : "Complete check-out"} <DoorOpen size={17} />
      </button>
    </div>}>
    <div className="departure-release">
      <div className="desk-identity"><strong>{guest}</strong><span>{room}</span></div>
      <div className="desk-settled"><CheckCircle2 size={18} />{credit ? `${deskMoney(credit)} folio credit` : "No amount due"}</div>
      {assigned && <p>Housekeeping receives a cleaning task when you release this room.</p>}
      <label><input type="checkbox" ref={check} disabled={busy} checked={left} onChange={event => setLeft(event.target.checked)} />
        {assigned ? `The guest has left ${room.toLowerCase()}.` : "The guest has left."}</label>
    </div>
  </DeskSheet>}
  </>;
}

function DepartureGuests({ reservation, onChanged }: { reservation: RecordItem; onChanged: () => void }) {
  const [state, setState] = useState<"idle" | "editing" | "saving" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button type="button" ref={trigger} className="departure-task" aria-haspopup="dialog" onClick={() => setState("idle")}>
      <Users size={19} aria-hidden="true" /><span>Staying guests<small>View register</small></span><ChevronRight size={17} />
    </button>
    {state && <Modal isOpen title="Staying guests" className="reservation-detail-modal stay-register-dialog"
      description={[reservation.guest_name, reservation.confirmation_number].filter(Boolean).join(" · ")} size="lg"
      returnFocusRef={trigger} unsaved={state === "editing"} closeOnOverlayClick={false}
      onClose={() => { if (state !== "saving") setState(null); }}>
      <ReservationPartyPanel reservationId={reservation.id} editable canSetDnd variant="review"
        onEditState={setState} onChanged={onChanged} />
    </Modal>}
  </>;
}

export function DepartureReview({ reservation, invoice, charges = [], busy, queue, tools, onClose, onRefresh, onCollect,
  onDetails, onLateCheckout, onPostCharge, onStatement, onConfirm }: DepartureProps) {
  const balance = folioAmount(invoice?.balance);
  const unavailable = balance === null;
  const settled = balance === 0;
  const count = nights(reservation.check_in, reservation.check_out);
  const departure = String(reservation.check_out ?? "").slice(0, 10);
  const dates = count ? `${fmtDate(reservation.check_in)} – ${formatStayDate(departure)}` : "Dates unavailable";
  const guests = reservation.guests ? `${reservation.guests} ${Number(reservation.guests) === 1 ? "guest" : "guests"}` : "";
  const room = reservation.room_number ? `Room ${reservation.room_number}` : "Room unassigned";
  const roomType = String(reservation.room_type || "");
  const photo = roomPhotosFor(undefined, roomType, { localSamples: true })[0];
  const guest = String(reservation.guest_name || "Guest");
  const credit = folioAmount(invoice?.credit_balance);
  const promo = bookedPromo(reservation);
  const netPaid = folioAmount(invoice?.paid);
  const label = unavailable ? "Balance unavailable" : !settled ? "Balance due" : credit === 0 ? "Settled" : "No amount due";
  const action = unavailable ? onRefresh : onCollect;
  const renderCharge = (charge: RecordItem) => (
    <div key={charge.id} className="departure-line" data-reversed={charge.status === "reversed"}>
      <ReceiptText size={17} /><span>{charge.description || String(charge.category || "Charge").replaceAll("_", " ")}
        {charge.status === "reversed" && " · Reversed"}</span>
      <strong>{deskMoney(charge.amount)}</strong>
    </div>
  );

  return <DeskSheet title="Check-out" busy={busy} onClose={onClose} className="departure-sheet"
    headerBrand={<>
      <span className="departure-symbol"><LogOut size={21} aria-hidden /></span>
      <div className="departure-tools">
        <span>{reservation.confirmation_number || reservation.id}</span>{queue}{tools}
      </div>
    </>}
    footer={<div className="departure-foot">
      <div>
        <span>{room}{!unavailable && !settled
          ? <b className="departure-mobile-due"> · {deskMoney(balance)} due</b>
          : " · In house"}</span>
        <strong>{guest}</strong>
      </div>
      {settled ? <ReleaseRoom key={reservation.id + room} guest={guest} room={room} assigned={Boolean(reservation.room_number)}
        credit={credit} busy={busy} onConfirm={onConfirm} /> : action && <button type="button" className="btn desk-primary" disabled={busy}
        aria-haspopup={unavailable ? undefined : "dialog"} onClick={action}>
        {busy ? "Please wait…" : unavailable ? "Refresh folio" : "Collect payment"}
        {unavailable ? <RefreshCw size={17} /> : <ArrowRight size={17} />}
      </button>}
    </div>}>
    <div className="departure-split">
      <section aria-label="Departing guest">
        <div className="departure-person">
          <span aria-hidden>{initials(guest)}</span>
          <div><h3>{guest}</h3><p>{[dates, guests].filter(Boolean).join(" · ")}</p></div>
        </div>
        <div className="departure-room">
          {roomType && <Image src={photo} alt="" unoptimized width={185} height={126} />}
          <div><h3>{room}</h3>{roomType && <strong>{roomType}</strong>}
            {count > 0 && <p>{count} {count === 1 ? "night" : "nights"}</p>}</div>
        </div>
        <fieldset className="departure-tasks" disabled={busy}>
          {onLateCheckout && <button type="button" className="departure-task" onClick={onLateCheckout} aria-haspopup="dialog">
            <Clock3 size={19} /><span>Check-out time<small>Review time or request late checkout</small></span><ChevronRight size={17} />
          </button>}
          {onDetails && <>
            <DepartureGuests key={reservation.id} reservation={reservation} onChanged={onRefresh} />
            <button type="button" className="departure-task" onClick={onDetails}>
              <FileText size={19} /><span>Stay details</span><ChevronRight size={17} />
            </button>
          </>}
        </fieldset>
      </section>
      <section className="departure-bill" aria-label="Guest folio">
        <div className="departure-row">
          <h3>Guest folio</h3>
          <button type="button" className="departure-link" disabled={busy} onClick={onClose}>View folio <ArrowUpRight size={16} /></button>
        </div>
        <div className="departure-items">
          <div className="departure-line"><BedDouble size={17} />
            <span>{roomType || "Original stay"}{count ? ` · ${count} ${count === 1 ? "night" : "nights"}` : ""}</span>
            <strong>{deskMoney(reservation.total)}</strong>
          </div>
          {charges.slice(0, 3).map(renderCharge)}
          <details className="departure-extra">
            <summary>{charges.length > 3 ? `${charges.length - 3} more charges & stay details` : "Booking details"} <ChevronDown size={16} /></summary>
            {charges.slice(3).map(renderCharge)}
            {promo && <div className="departure-row"><span>Promo {promo.code} applied</span><strong>−{deskMoney(promo.discount)}</strong></div>}
            <div className="departure-row"><span>Required deposit</span><strong>{deskMoney(reservation.deposit_required)}</strong></div>
          </details>
        </div>
        <dl className="departure-totals">
          <div><dt>Total charges</dt><dd>{deskMoney(invoice?.amount)}</dd></div>
          <div><dt>Net paid</dt><dd>{netPaid ? "−" : ""}{deskMoney(netPaid)}</dd></div>
          {credit !== null && credit > 0 && <div><dt>Folio credit</dt><dd>{deskMoney(credit)}</dd></div>}
          <div data-clear={settled}><dt>{settled && <CheckCircle2 size={18} />}{label}</dt><dd>{deskMoney(balance)}</dd></div>
        </dl>
        {unavailable ? <p role="status">Refresh the folio before taking payment or releasing the room.</p> :
          <div className="departure-row">
            {onPostCharge && <button type="button" className="departure-link" disabled={busy} onClick={onPostCharge}><Plus size={17} /> Post charge</button>}
            {onStatement && <button type="button" className="departure-link" disabled={busy} onClick={onStatement}><FileText size={17} /> Statement</button>}
          </div>}
        {!unavailable && !settled && <p role="status">A departure with an unpaid balance requires a manager-approved exception.</p>}
      </section>
    </div>
  </DeskSheet>;
}
