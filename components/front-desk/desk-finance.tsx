import { useState, type ComponentProps, type ReactNode } from "react";
import { ArrowRight, Banknote, CheckCircle2, ChevronDown, CircleAlert, CreditCard, Landmark, RefreshCw, Smartphone, Wallet } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { SideRoom } from "@/components/ui/modal-parts";
import type { RecordItem } from "@/lib/types";
import { formatStayDate } from "@/lib/format";
import { bookedPromo } from "@/lib/promo-codes";
import "./desk-finance.css";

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
  "title" | "titleSuffix" | "description" | "onClose" | "children" | "footer" | "className" | "aside" | "initialFocusRef" | "confirmDiscard"> & { busy: boolean }) {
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
  const title = balance === null ? "Balance unavailable" : settled ? "Settled" : "Balance due";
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
      <div className="desk-baseline">Original stay {deskMoney(reservation.total)}{promo && ` after promo ${promo.code} (${deskMoney(-promo.discount)})`} · Required deposit {deskMoney(reservation.deposit_required)}</div>
      {children}
    </section>
  );
}

type DepartureProps = FolioProps & {
  charges?: RecordItem[];
  busy: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onCollect?: () => void;
  onConfirm: () => void;
};

export function DepartureReview({ reservation, invoice, charges, busy, onClose, onRefresh, onCollect, onConfirm }: DepartureProps) {
  const balance = folioAmount(invoice?.balance);
  const unavailable = balance === null;
  const settled = balance === 0;
  const arrival = String(reservation.check_in ?? "");
  const departure = String(reservation.check_out ?? "");
  const dated = [arrival, departure].every(value => Number.isFinite(Date.parse(value + "T00:00:00Z")));
  const room = reservation.room_number ? `Room ${reservation.room_number}` : "Room unassigned";
  const action = unavailable ? onRefresh : settled ? onConfirm : onCollect;
  return (
    <DeskSheet title="Review checkout" busy={busy} onClose={onClose}
      description={`${reservation.guest_name || "Guest"} · ${room} · ${reservation.confirmation_number || reservation.id}`}
      aside={<>
        <h3>The room after this</h3>
        <SideRoom top="Room" room={String(reservation.room_number ?? "")} line={String(reservation.room_type ?? "")}
          status={unavailable ? "Balance not checked" : settled ? "Goes to cleaning" : "Stays with the guest"} tone={settled ? "ok" : "warn"} />
        <div role="status">
          <p data-tone={settled ? "ok" : "warn"}><strong>{unavailable ? "Check the balance first" : settled ? "Ready for checkout" : "Payment required"}</strong></p>
          <p>{unavailable ? "Refresh the folio to verify the balance before releasing the room."
            : settled ? "Confirm the guest has departed. Haven will release the room and record the housekeeping turnover."
            : "Settle the balance before departure, or follow the manager-approved checkout exception process."}</p>
        </div>
      </>}
      footer={<div className="desk-actions">
        <button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>View folio</button>
        {action && <button type="button" className="btn desk-primary" disabled={busy} onClick={action}>
          {busy ? "Please wait…" : unavailable ? "Refresh folio" : settled ? "Confirm checkout" : "Collect payment"}
          {unavailable ? <RefreshCw size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
        </button>}
      </div>}>
      <div className="desk-departure">
        <div className="desk-checks">
          <div className="desk-stay"><strong>{reservation.status === "checked_in" && <CheckCircle2 size={16} />} {reservation.room_type}</strong>
            {dated && <span>{formatStayDate(arrival)} – {formatStayDate(departure)}</span>}</div>
          {charges && <details>
            <summary>Review charges ({charges.length}) <ChevronDown size={16} /></summary>
            {!charges.length && <p>No itemized charges on file.</p>}
            {charges.map(charge => <div key={charge.id} className="desk-stay">
              <span>{charge.description || charge.category}{charge.status === "reversed" && " · Reversed"}</span>
              <strong>{deskMoney(charge.amount)}</strong>
            </div>)}
          </details>}
        </div>
        <FolioSummary reservation={reservation} invoice={invoice} />
      </div>
    </DeskSheet>
  );
}
