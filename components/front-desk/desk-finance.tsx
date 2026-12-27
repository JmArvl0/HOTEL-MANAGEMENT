import { useState, type ComponentProps, type ReactNode } from "react";
import { ArrowRight, Banknote, DoorOpen, CheckCircle2, ChevronDown, CircleAlert, CreditCard, Landmark, RefreshCw, Smartphone, Wallet } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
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
  const credit = folioAmount(invoice?.credit_balance);
  const promo = bookedPromo(reservation);
  return (
    <DeskSheet title="Review checkout" busy={busy} onClose={onClose} className="desk-transaction"
      footer={<div className="desk-actions">
        <button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>View folio</button>
        {action && <button type="button" className="btn desk-primary" disabled={busy} onClick={action}>
          {busy ? "Please wait…" : unavailable ? "Refresh folio" : settled ? "Confirm checkout" : "Collect payment"}
          {unavailable ? <RefreshCw size={16} /> : settled ? <DoorOpen size={16} /> : <ArrowRight size={16} />}
        </button>}
      </div>}>
      <div className="desk-departure">
        <div className="desk-identity">
          <strong>{reservation.guest_name || "Guest"} · {room}</strong>
          <span>{dated ? `${formatStayDate(arrival)} – ${formatStayDate(departure)}` : reservation.confirmation_number || reservation.id}</span>
        </div>
        <DeskTotals rows={[["Total charges", deskMoney(invoice?.amount)], ["Net paid", deskMoney(invoice?.paid)],
          ...((credit ?? 0) > 0 ? [["Folio credit", deskMoney(credit)] as [string, string]] : [])]}
          label={unavailable ? "Balance unavailable" : !settled ? "Balance due" : credit === 0 ? "Settled" : "No amount due"} value={deskMoney(balance)} />
        <details className="desk-checks">
          <summary>Review charges <ChevronDown size={16} /></summary>
          <div className="desk-stay"><span>{reservation.room_type} · {reservation.confirmation_number || reservation.id}</span></div>
          <div className="desk-stay">Original stay <strong>{deskMoney(reservation.total)}</strong></div>
          {promo && <div className="desk-stay">Promo {promo.code} <strong>−{deskMoney(promo.discount)}</strong></div>}
          <div className="desk-stay">Required deposit <strong>{deskMoney(reservation.deposit_required)}</strong></div>
          {charges?.map(charge => <div key={charge.id} className="desk-stay">
            <span>{charge.description || charge.category}{charge.status === "reversed" && " · Reversed"}</span>
            <strong>{deskMoney(charge.amount)}</strong>
          </div>)}
        </details>
        <p className="desk-guidance" role="status" data-clear={settled}>
          {unavailable ? "Refresh the folio to verify the balance before releasing the room."
            : settled ? `Confirm the guest has left. ${room === "Room unassigned" ? "The room" : room} will go to Housekeeping for cleaning.`
            : "Settle the balance before departure, or follow the manager-approved checkout exception process."}
        </p>
      </div>
    </DeskSheet>
  );
}
