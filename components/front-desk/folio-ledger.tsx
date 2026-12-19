"use client";

import { useState } from "react";
import { ChevronDown, PackageOpen, ReceiptText, RotateCcw, Scale } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatPaymentSubmittedAt, pendingPaymentLabel } from "@/lib/payment-display";
import type { RecordItem } from "@/lib/types";
import { deskMoney, folioAmount, TenderIcon } from "./desk-finance";

type Entries = {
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
    const method = record.method === "gcash" ? "GCash" : describe(record.method);
    entries.push({
      kind: refund ? "Refund" : "Payment", record, title: [method, refund ? "refund" : "payment"].filter(Boolean).join(" "),
      time: String(record.verified_at || record.submitted_at || record.created_at || ""), status: String(record.status || ""),
      amount: record.amount, sign: !refund && record.status === "paid" ? "−" : undefined,
      note: [describe(record.purpose), record.reference, record.decision_reason].filter(Boolean).join(" · "),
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

export function FolioLedger({ detail, onReceipt, onReverse }: {
  detail: Entries;
  onReceipt?: (paymentId: string) => void;
  onReverse?: (charge: RecordItem) => void;
}) {
  const [filter, setFilter] = useState("");
  const all = entriesFor(detail);
  const entries = filter ? all.filter(entry => entry.kind.startsWith(filter)) : all;
  return (
    <section className="desk-ledger" aria-label="Transaction history">
      <div className="desk-ledger-heading">
        <h3>Transactions</h3>
        <select aria-label="Filter transactions" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All activity</option>
          {["Charge", "Payment", "Adjustment", "Refund"].map(kind => <option value={kind} key={kind}>{kind}s</option>)}
        </select>
      </div>
      {!entries.length && <p className="desk-no-entries" role="status">
        <PackageOpen aria-hidden="true" size={24} />
        {filter ? "No matching transactions." : "No transactions recorded yet."}
      </p>}
      {entries.map(({ kind, record, title, time, amount, sign, status, note }) => (
        <details className="desk-entry" key={`${kind}-${record.id}`}>
          <summary>
            <span className="desk-entry-icon" data-kind={kind} aria-hidden="true">
              {record.method ? <TenderIcon method={String(record.method)} /> : kind === "Charge" ? <ReceiptText size={18} />
                : kind === "Adjustment" ? <Scale size={18} /> : <RotateCcw size={18} />}
            </span>
            <span className="desk-entry-title">{title}
              <small>{time ? formatPaymentSubmittedAt(time) : "Time unavailable"}</small>
            </span>
            {status && <StatusBadge status={status} label={pendingPaymentLabel(status, record.method) || describe(status)} size="sm" />}
            <strong data-credit={sign === "−"}>{folioAmount(amount) === null ? "—" : `${sign ?? ""}${deskMoney(amount)}`}</strong>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="desk-entry-detail">
            <span>{kind} · {note || record.id}</span>
            {record.method && record.status === "paid" && onReceipt &&
              <button type="button" className="btn btn-soft" onClick={() => onReceipt(String(record.id))}>View receipt</button>}
            {kind === "Charge" && record.status !== "reversed" && onReverse &&
              <button type="button" className="btn btn-soft" onClick={() => onReverse(record)}>Reverse</button>}
          </div>
        </details>
      ))}
    </section>
  );
}
