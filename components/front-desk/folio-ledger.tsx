"use client";

import { useId, useState, type ReactNode } from "react";
import { BedDouble, ChevronDown, FileText, History, PackageOpen, ReceiptText, RotateCcw, Rows3, Scale, Shirt, Utensils, Wallet } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { Modal } from "@/components/ui/Modal";
import { CorrectionJournal } from "@/components/folios/correction-journal";
import { fromCentavos, toCentavos } from "@/lib/format";
import { RoomNights } from "@/components/folios/room-nights";
import type { RoomNight } from "@/lib/room-nights";
import { bookedPromo } from "@/lib/promo-codes";
import { fmtDate } from "@/components/manager/manager-dashboard-shared";
import { isBookingPayment, paymentCase, PaymentRecoveryDesk } from "@/components/payments/payment-recovery-desk";
import PaymentDetailsDialog from "@/components/manager/payment-details-dialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatPaymentSubmittedAt, pendingPaymentLabel } from "@/lib/payment-display";
import type { RecordItem } from "@/lib/types";
import { deskMoney, folioAmount, TenderIcon } from "./desk-finance";

type Entries = {
  reservation?: RecordItem;
  roomNights?: RoomNight[];
  documents?: RecordItem[];
  charges: RecordItem[];
  adjustments: RecordItem[];
  payments: RecordItem[];
  refunds: RecordItem[];
  refundAttempts: RecordItem[];
};
type Entry = {
  kind: "Charge" | "Payment" | "Adjustment" | "Refund" | "Refund attempt";
  record: RecordItem;
  title: string;
  time: string;
  amount?: unknown;
  sign?: "−" | "+";
  status?: string;
  note?: string;
};

const describe = (value: unknown) => String(value || "").replaceAll("_", " ").replace(/^./, first => first.toUpperCase());
const when = (entry: Entry) => Date.parse(entry.time) || 0;

function StaffJournal({ detail, initial }: { detail: Entries; initial: string }) {
  const reversed = new Map<string, number>();
  const fixes = detail.adjustments.flatMap(item => {
    const amount = folioAmount(item.amount);
    if (amount === null) return [];
    const chargeId = item.source_charge_id ? String(item.source_charge_id) : null;
    if (item.transaction_type === "reversal" && chargeId) reversed.set(chargeId, (reversed.get(chargeId) ?? 0) + toCentavos(amount));
    return [{ id: item.id, chargeId, amount: item.direction === "credit" ? -amount : amount,
      at: String(item.created_at || ""), reason: String(item.reason || ""), kind: String(item.transaction_type || "adjustment") }];
  });
  const charges = detail.charges.flatMap(item => {
    const amount = folioAmount(item.amount);
    return amount === null ? [] : [{ id: item.id, name: String(item.description || "Charge"), amount, removed: fromCentavos(reversed.get(item.id) ?? 0) }];
  });
  return <CorrectionJournal folio={{ fixes, charges }} initial={initial} />;
}

// Requests, attempts and reversed charges are activity, not additional financial postings.
// Only the server's invoice determines the balance.
function entriesFor({ charges, adjustments, payments, refunds, refundAttempts }: Entries) {
  const entries: Entry[] = [];
  for (const record of charges) {
    entries.push({
      kind: "Charge", record, title: String(record.description || describe(record.category) || "Hotel charge"),
      time: String(record.created_at || ""), amount: record.amount, status: String(record.status || "posted"),
      note: describe(record.category),
    });
  }
  for (const record of payments) {
    const refund = record.purpose === "refund";
    const method = ["gcash", "manual_gcash"].includes(String(record.method)) ? "GCash" :
      record.method === "gateway_xendit" ? "Xendit" : describe(record.method);
    const purpose = refund ? "Refund" : record.purpose === "reservation_deposit" ? "Booking deposit" : describe(record.purpose) || "Payment";
    entries.push({
      kind: refund ? "Refund" : "Payment", record, title: [purpose, method].filter(Boolean).join(" · "),
      time: String(record.verified_at || record.submitted_at || record.created_at || ""), status: String(record.status || ""),
      amount: record.amount, sign: !refund && record.status === "paid" ? "−" : undefined,
      note: [record.reference, record.decision_reason].filter(Boolean).join(" · "),
    });
  }
  for (const record of adjustments) {
    entries.push({
      kind: "Adjustment", record, title: describe(record.transaction_type) || "Adjustment", time: String(record.created_at || ""),
      amount: record.amount, sign: record.direction === "credit" ? "−" : "+", note: String(record.reason || ""),
    });
  }
  for (const record of refunds) {
    entries.push({ kind: "Refund", record, title: "Refund request", time: String(record.processed_at || record.created_at || ""),
      status: String(record.status || ""), amount: record.eligible_amount, note: String(record.reference || "Sent to Finance") });
  }
  for (const record of refundAttempts) {
    entries.push({ kind: "Refund attempt", record, title: "Refund attempt", time: String(record.attempted_at || ""),
      status: String(record.status || ""), note: String(record.reason || record.reference || "") });
  }
  return entries.sort((a, b) => when(b) - when(a));
}

const tabs = [["Entries", Rows3], ["Payments", Wallet], ["Documents", FileText], ["History", History]] as const;

function OriginalStay({ stay, nights }: { stay: RecordItem; nights: RoomNight[] }) {
  const promo = bookedPromo(stay);
  return <details className="desk-entry">
    <summary>
      <span className="desk-entry-icon"><BedDouble size={17} /></span>
      <span className="desk-entry-title">Original stay
        <small>{fmtDate(stay.check_in)} – {fmtDate(stay.check_out)}</small>
      </span>
      <strong>{deskMoney(stay.total)}</strong><ChevronDown size={16} />
    </summary>
    <div className="desk-entry-detail">
      <span>{stay.room_type}{promo && ` · Promo ${promo.code} (−${deskMoney(promo.discount)})`}</span>
      <span>Required deposit · {deskMoney(stay.deposit_required)}</span>
      <RoomNights nights={nights} checkIn={String(stay.check_in)} checkOut={String(stay.check_out)} />
    </div>
  </details>;
}

export function FolioLedger({ detail, onReceipt, onReverse, documentActions }: {
  detail: Entries;
  onReceipt?: (paymentId: string) => void;
  onReverse?: (charge: RecordItem) => void;
  documentActions?: ReactNode;
}) {
  const [filter, setFilter] = useState("");
  const [paymentId, setPaymentId] = useState<string>();
  const [correction, setCorrection] = useState<string>();
  const selected = detail.payments.find(payment => payment.id === paymentId);
  const [tab, setTab] = useState<typeof tabs[number][0]>("Entries");
  const id = useId();
  const history = tab === "History";
  const online = tab === "Payments" ? detail.payments.filter(isBookingPayment).map(row => paymentCase(row, detail.reservation)) : [];
  const entries = entriesFor(detail).filter(({ kind, record }) => {
    if (history) return kind.startsWith(filter);
    if (tab === "Payments") return (kind === "Payment" && !isBookingPayment(record)) || kind.startsWith("Refund");
    if (tab === "Documents") return Boolean(onReceipt && kind === "Payment" && record.status === "paid");
    return kind === "Charge" || kind === "Adjustment" || record.status === "paid";
  });
  const docs = tab === "Documents" ? detail.documents ?? [] : [];
  const original = tab === "Entries" && detail.reservation;
  return (
    <section className="desk-ledger" aria-label="Transaction history">
      <SlidingRail active={tab} role="tablist" aria-label="Folio details">
        {tabs.map(([name, Icon]) => <button key={name} type="button" id={id + name} role="tab" aria-selected={name === tab}
          tabIndex={name === tab ? 0 : -1} aria-controls={id + "-panel"} onClick={() => setTab(name)}>
          <Icon size={16} /> {name}
        </button>)}
      </SlidingRail>
      <div key={tab} role="tabpanel" id={id + "-panel"} aria-labelledby={id + tab}>
        {history && <div className="desk-ledger-heading">
          <strong>All activity</strong>
          <select aria-label="Filter transactions" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">All types</option>
            {["Charge", "Payment", "Adjustment", "Refund"].map(kind => <option value={kind} key={kind}>{kind}s</option>)}
          </select>
        </div>}
        {online.length > 0 && <PaymentRecoveryDesk scoped rows={online} onDetails={setPaymentId} onReceipt={onReceipt} />}
        {tab === "Documents" && documentActions}
        {docs.map(document => <div className="desk-issued" key={document.id}>
          <FileText size={17} /><strong>{document.document_number}</strong>
          <span>{describe(document.document_type)} · {formatPaymentSubmittedAt(document.created_at)}</span>
        </div>)}
        {!entries.length && !online.length && !docs.length && !original && <p className="desk-no-entries" role="status">
          <PackageOpen aria-hidden="true" size={21} />
          {history && filter ? "No matching transactions." : tab === "Documents" ? "No documents issued yet." :
            tab === "Payments" ? "No payments or refunds yet." : "No transactions recorded yet."}
        </p>}
        {entries.map(({ kind, record, title, time, amount, sign, status, note }) => {
          const receipt = kind === "Payment" && record.status === "paid" && onReceipt;
          const Icon = kind === "Charge" ? record.category === "laundry" ? Shirt : record.category === "room_service" ? Utensils : ReceiptText :
            kind === "Adjustment" ? Scale : RotateCcw;
          if (tab === "Documents" && receipt) return <button className="desk-receipt-link" key={record.id} type="button"
            onClick={() => receipt(String(record.id))}><ReceiptText size={17} /> {title} · {deskMoney(amount)} <span>View receipt</span></button>;
          return <details className="desk-entry" key={`${kind}-${record.id}`}>
            <summary>
              <span className="desk-entry-icon" data-kind={kind} data-credit={sign === "−"} aria-hidden="true">
                {record.method ? <TenderIcon method={String(record.method)} /> : <Icon size={17} />}
              </span>
              <span className="desk-entry-title">{title}
                <small>{time ? formatPaymentSubmittedAt(time) : "Time unavailable"}</small>
                {status && (history || !["paid","posted"].includes(status)) &&
                  <StatusBadge status={status} label={pendingPaymentLabel(status, record.method) || describe(status)} size="sm" />}
              </span>
              <strong data-credit={sign === "−"}>{folioAmount(amount) === null ? "—" : `${sign ?? ""}${deskMoney(amount)}`}</strong>
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <div className="desk-entry-detail">
              <span>{[kind, note, record.id].filter(Boolean).join(" · ")}</span>
              {kind === "Payment" && <button type="button" className="btn btn-soft" onClick={() => setPaymentId(record.id)}>Payment details</button>}
              {kind === "Adjustment" && <button type="button" className="btn btn-soft" onClick={() => setCorrection(record.id)}>Correction details</button>}
              {receipt && <button type="button" className="btn btn-soft" onClick={() => receipt(String(record.id))}>View receipt</button>}
              {kind === "Charge" && record.status !== "reversed" && onReverse &&
                <button type="button" className="btn btn-soft" onClick={() => onReverse(record)}>Reverse</button>}
            </div>
          </details>;
        })}
        {original && <OriginalStay stay={original} nights={detail.roomNights ?? []} />}
      </div>
      {selected && <PaymentDetailsDialog item={selected} stay={detail.reservation} onClose={() => setPaymentId(undefined)} />}
      {correction && <Modal isOpen size="xl" title="Correction journal" description={String(detail.reservation?.guest_name || "Guest")}
        onClose={() => setCorrection(undefined)}><StaffJournal detail={detail} initial={correction} /></Modal>}
    </section>
  );
}
