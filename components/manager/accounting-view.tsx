"use client";
import XenditReconciliationPanel from "@/components/manager/xendit-reconciliation-panel";
import { useState } from "react";
import { Plus, Search, Wallet, ReceiptText, TrendingUp, CircleDollarSign, Scale, CalendarCheck, Landmark, AlertTriangle, FileText, ClipboardCheck } from "lucide-react";
import { pendingPaymentLabel } from "@/lib/payment-display";
import { Modal } from "@/components/ui/Modal";
import { ratePercent } from "@/lib/accounting";
import type { AccountingLedger } from "@/lib/accounting";
import type { AccountingSection, RecordItem } from "@/lib/types";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ModuleSummaryCards, type ModuleSummaryCard } from "@/components/manager/module-summary-cards";
import { HavenDataToolbar, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { PageHeader } from "@/components/ui/Navigation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { accountingViews, label, pesoExact, fmtStamp } from "./manager-dashboard-shared";
import { SideSlip } from "@/components/ui/modal-parts";
 export function AccountingDetailTable({ title, subtitle, ariaLabel, headers, rows, renderRow }: { title: string; subtitle: string; ariaLabel: string; headers: string[]; rows: Record<string, unknown>[]; renderRow: (row: Record<string, unknown>) => React.ReactNode; }) {
  const page = useTablePagination(rows); return <article className="panel">
    <div className="panel-heading">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
    </div>
    <div className="table-scroll">
      <table aria-label={ariaLabel}>
        <thead>
          <tr>
            {headers.map(header => <th key={header}>{header}</th>)}
          </tr>
        </thead>
        <tbody>{page.rows.map(renderRow)}</tbody>
      </table>
    </div>
    <TablePagination {...page} onPageChange={page.setPage} noun="records" note="Financial chronology retained." />
  </article>;
} export function AccountingView({ section, ledger, search, setSearch, reverseCharge, recordAdjustment, recordReconciliation, generateDocument, canAdjust, canReconcile, canIssueDocument }: { section: Exclude<AccountingSection, "cash_shifts">; ledger: AccountingLedger | null; search: string; setSearch: (s: string) => void; reverseCharge: (x: RecordItem) => void; recordAdjustment: (reservationId: string) => void; recordReconciliation: () => void; generateDocument: (payload: { documentType: "receipt"; paymentId: string; } | { documentType: "folio"; reservationId: string; }) => void; canAdjust: boolean; canReconcile: boolean; canIssueDocument: boolean; }) {
  const [viewing, setViewing] = useState<RecordItem | null>(null); const view = accountingViews[section]; const matchingRows = ledger ? (ledger[view.source] as Record<string, unknown>[]).filter(row => JSON.stringify(row).toLowerCase().includes(search.toLowerCase())) : []; const page = useTablePagination(matchingRows); if (!ledger) return <div className="empty">
    <Search />
    <h3>Ledger unavailable</h3>
    <p>
      The financial ledger requires the shared hotel database. Configure
      Supabase to open the finance review workspaces.
    </p>
  </div>;
  const m = ledger.metrics;
  const cards: Record<Exclude<AccountingSection, "cash_shifts">, ModuleSummaryCard[]> = {
    transactions: [
      { label: "Gross collected", value: pesoExact(m.grossCollected), hint: "Settled payments", icon: Wallet, tone: "done" },
      { label: "Refunds issued", value: pesoExact(m.refundsIssued), hint: "Settled refunds", icon: ReceiptText, tone: "attention" },
      { label: "Net collections", value: pesoExact(m.netCollections), hint: "Collected less refunded", icon: TrendingUp, tone: "active" },
    ],
    folios: [
      { label: "Outstanding balance", value: pesoExact(m.outstandingBalance), hint: "Across open folios", icon: CircleDollarSign, tone: "attention" },
      { label: "Folio credit", value: pesoExact(m.folioCredit), hint: "Overpayment held", icon: Wallet, tone: "active" },
      { label: "Net collections", value: pesoExact(m.netCollections), hint: "Collected less refunded", icon: TrendingUp, tone: "active" },
      { label: "Open folios", value: String(ledger.invoices.filter(row => Number(row.balance || 0) > 0).length), hint: "With a balance due", icon: ReceiptText, tone: "today" },
    ],
    reconciliation: [
      { label: "Unexplained variance", value: pesoExact(m.openReconciliationVariance), hint: "Flagged periods", icon: Scale, tone: "attention" },
      { label: "Periods recorded", value: String(ledger.reconciliations.length), hint: "Manual statement checks", icon: CalendarCheck, tone: "today" },
      { label: "Cash variance", value: pesoExact(m.cashVariance), hint: "From closed shifts", icon: Landmark, tone: "active" },
      { label: "Failed refunds", value: String(m.failedRefunds), hint: "Retryable", icon: AlertTriangle, tone: "danger" },
    ],
    documents: [
      { label: "Documents issued", value: String(ledger.documents.length), hint: "Receipts and statements", icon: FileText, tone: "active" },
      { label: "Receipts", value: String(ledger.documents.filter(row => row.document_type === "receipt").length), hint: "Settled payments", icon: ReceiptText, tone: "done" },
      { label: "Folio statements", value: String(ledger.documents.filter(row => row.document_type === "folio").length), hint: "Point-in-time snapshots", icon: ClipboardCheck, tone: "today" },
      { label: "Net collections", value: pesoExact(m.netCollections), hint: "Collected less refunded", icon: TrendingUp, tone: "active" },
    ],
  };
  const rows = page.rows; const actions = (row: Record<string, unknown>) => {
    if (section === "transactions") return <div className="reservation-actions">
      {canIssueDocument && row.status === "paid" && <button className="table-action" onClick={() => generateDocument({ documentType: "receipt", paymentId: String(row.id) })}>
        Receipt
      </button>}
      {row.status === "failed" && <small>{label(row.decision_reason)}</small>}
    </div>; if (section === "folios") return <div className="reservation-actions">
      {canAdjust && row.status !== "cancelled" && <button className="table-action" onClick={() => recordAdjustment(String(row.reservation_id))}>
        Adjust
      </button>}
      {canIssueDocument && <button className="table-action" onClick={() => generateDocument({ documentType: "folio", reservationId: String(row.reservation_id) })}>
        Statement
      </button>}
    </div>; if (section === "reconciliation") return <div className="reservation-actions">
      {row.notes ? <small>{label(row.notes)}</small> : <span>No variance note</span>}
    </div>; if (section === "documents") return <div className="reservation-actions">
      <button className="table-action" onClick={() => setViewing(row as RecordItem)}>
        View
      </button>
    </div>; return <span>{label(row.created_at)}</span>;
  }; return <>
    {section === "transactions" && canReconcile && <XenditReconciliationPanel />}
    <PageHeader variant="band" eyebrow="Finance review" title={view.title} subtitle={view.subtitle} actions={<>
      {section === "reconciliation" && canReconcile && <button className="btn btn-accent" onClick={recordReconciliation}>
        <Plus size={17} /> <span>Record reconciliation</span>
      </button>}
    </>} />
    <ModuleSummaryCards layout="amounts" cards={cards[section]} ariaLabel={`${view.title} summary`} />
    <HavenDataToolbar
      search={<HavenSearchInput value={search} onValueChange={setSearch} label={`Search ${view.title.toLowerCase()}`} placeholder={`Search ${view.title.toLowerCase()}...`} />}
      resultCount={matchingRows.length}
      resultNoun="ledger records"
      hasActiveFilters={search.trim() !== ""}
      onClearFilters={() => setSearch("")}
      label={`Search ${view.title.toLowerCase()}`}
    />
    <div className="data-panel">
      <div className="table-scroll">
        <table aria-label="Ledger records">
          <thead>
            <tr>
              {view.columns.map(column => <th key={column.key}>{column.label}</th>)}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => <tr key={String(row.id)}>
              {view.columns.map(column => <td key={column.key}>
                {column.key === "status" ? <StatusBadge status={String(row.status)} label={(section === "transactions" ? pendingPaymentLabel(row.status, row.method) : null) ?? label(row.status)} /> : column.money ? <strong>{pesoExact(row[column.key])}</strong> : label(row[column.key] as string)}
              </td>)}
              <td>{actions(row)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {matchingRows.length === 0 && <div className="empty">
        <Search />
        <h3>Nothing recorded yet</h3>
        <p>No financial records match this workspace.</p>
      </div>}
      <TablePagination {...page} onPageChange={page.setPage} noun="ledger records" note={section === "transactions" ? "Settlement order retained." : section === "folios" ? "Every folio figure is recomputed server-side." : section === "reconciliation" ? "Statement order retained." : "Documents are immutable snapshots."} />
    </div>
    {section === "folios" && ledger.charges.length > 0 && <AccountingDetailTable title="Recent folio charges" subtitle="Posted by hotel operations; reversible by the day-close Manager (within the Owner's limit) or the Owner" ariaLabel="Recent folio charges" headers={["Reservation", "Description", "Category", "Amount", "Status", "Actions"]} rows={ledger.charges} renderRow={charge => <tr key={String(charge.id)}>
      <td>{label(charge.reservation_id as string)}</td>
      <td>{label(charge.description as string)}</td>
      <td>{label(charge.category as string)}</td>
      <td>
        <strong>{pesoExact(charge.amount)}</strong>
      </td>
      <td>
        <StatusBadge status={String(charge.status)} label={label(charge.status)} />
      </td>
      <td>
        {canAdjust && charge.status !== "reversed" && <button className="table-action" onClick={() => reverseCharge(charge as RecordItem)}>
          Reverse
        </button>}
      </td>
    </tr>} />}
    {section === "reconciliation" && ledger.refundAttempts.length > 0 && <AccountingDetailTable title="Refund settlement attempts" subtitle="No external refund provider is connected - every attempt is operator-recorded" ariaLabel="Recent refund attempts" headers={["Attempted", "Refund", "Reference", "Detail", "Status"]} rows={ledger.refundAttempts} renderRow={attempt => <tr key={String(attempt.id)}>
      <td>{label(attempt.attempted_at as string)}</td>
      <td>{label(attempt.refund_request_id as string)}</td>
      <td>{label(attempt.reference as string)}</td>
      <td>{label(attempt.reason as string)}</td>
      <td>
        <StatusBadge status={String(attempt.status)} label={label(attempt.status)} />
      </td>
    </tr>} />}
    {section === "folios" && ledger.adjustments.length > 0 && <AccountingDetailTable title="Adjustments, credits and write-offs" subtitle="Financial corrections recorded as new entries - nothing is overwritten" ariaLabel="Recent folio adjustments" headers={["Reservation", "Type", "Direction", "Amount", "Reason", "Recorded"]} rows={ledger.adjustments} renderRow={adjustment => <tr key={String(adjustment.id)}>
      <td>{label(adjustment.reservation_id as string)}</td>
      <td>{label(adjustment.transaction_type as string)}</td>
      <td>{label(adjustment.direction as string)}</td>
      <td>
        <strong>
          {adjustment.direction === "credit" ? "-" : "+"}
          {pesoExact(adjustment.amount)}
        </strong>
      </td>
      <td>{label(adjustment.reason as string)}</td>
      <td>{label(adjustment.created_at as string)}</td>
    </tr>} />}
    {viewing && <DocumentViewerModal item={viewing} close={() => setViewing(null)} />}
  </>;
} // Immutable financial-document viewer. Everything shown was frozen server-side at issue
// time — this renders the snapshot, it never recomputes. The tax breakdown lines were
// derived from the reservation's frozen rates at generation; documents issued before
// tax configuration simply have no breakdown section.
export function DocumentViewerModal({ item, close }: { item: RecordItem; close: () => void; }) {
  const snap = (item.snapshot ?? {}) as Record<string, unknown>; const tax = snap.taxBreakdown as { vatRateBp: number; serviceChargeBp: number; netSubtotal: number; serviceCharge: number; vatAmount: number; grossTotal: number; } | null | undefined; const list = (key: string) => Array.isArray(snap[key]) ? snap[key] as Record<string, unknown>[] : []; const isReceipt = String(snap.documentType ?? "") === "receipt"; const money = (value: unknown) => pesoExact(Number(value ?? 0)); return <Modal isOpen onClose={close} title={`${isReceipt ? "Payment receipt" : "Folio statement"} ${label(item.document_number)}`} description={`Immutable snapshot · issued ${fmtStamp(String(snap.generatedAt ?? ""))} · never edited after issue`} size="lg" className="approval-review-modal" aside={<>
      <h3>{isReceipt ? "On this receipt" : "On this folio"}</h3>
      <SideSlip title={label(snap.guestName)} sub={label(item.document_number)} lines={[
        { label: "Folio amount", value: money(snap.folioAmount) }, { label: "Paid", value: `-${money(snap.paid)}`, hot: true },
      ]} total={["Balance", money(snap.balance)]} />
    </>} footer={<button className="btn btn-soft" onClick={close}>
    Close
  </button>}>
    <div className="approval-review-grid">
      <section>
        <h3>Document</h3>
        <dl>
          <div>
            <dt>Number</dt>
            <dd>{label(item.document_number)}</dd>
          </div>
          <div>
            <dt>Guest</dt>
            <dd>{label(snap.guestName)}</dd>
          </div>
          <div>
            <dt>Stay</dt>
            <dd>
              {label(snap.roomType)} · {label(snap.checkIn)} →{" "}
              {label(snap.checkOut)}
            </dd>
          </div>
          <div>
            <dt>Reservation</dt>
            <dd>{label(snap.confirmationNumber || snap.reservationId)}</dd>
          </div>
        </dl>
      </section>
      <section>
        <h3>Financial position at issue</h3>
        <dl>
          {Boolean(snap.terminalSettlement) && <div>
            <dt>Original reservation obligation</dt>
            <dd>{money(snap.originalFolioAmount)}</dd>
          </div>}
          <div>
            <dt>Folio amount</dt>
            <dd>
              <b>{money(snap.folioAmount)}</b>
            </dd>
          </div>
          <div>
            <dt>Paid</dt>
            <dd>{money(snap.paid)}</dd>
          </div>
          <div>
            <dt>Balance</dt>
            <dd>{money(snap.balance)}</dd>
          </div>
          {Number(snap.creditBalance ?? 0) > 0 && <div>
            <dt>Credit held</dt>
            <dd>{money(snap.creditBalance)}</dd>
          </div>}
          <div>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={String(snap.folioStatus ?? "")} label={label(snap.folioStatus)} />
            </dd>
          </div>
        </dl>
      </section>
    </div>
    {tax && <section className="approval-review-section">
      <h3>Tax breakdown · VAT-inclusive</h3>
      <dl>
        <div>
          <dt>Net subtotal</dt>
          <dd>{money(tax.netSubtotal)}</dd>
        </div>
        <div>
          <dt>Service charge ({ratePercent(tax.serviceChargeBp)})</dt>
          <dd>{money(tax.serviceCharge)}</dd>
        </div>
        <div>
          <dt>VAT ({ratePercent(tax.vatRateBp)})</dt>
          <dd>{money(tax.vatAmount)}</dd>
        </div>
        <div>
          <dt>Gross total</dt>
          <dd>
            <b>{money(tax.grossTotal)}</b>
          </dd>
        </div>
      </dl>
      <p className="muted">
        Derived from the frozen rates at issue: displayed prices already
        include service charge and VAT; the lines above always sum to the
        gross.
      </p>
    </section>}
    {list("charges").length > 0 && <section className="approval-review-section">
      <h3>Charges</h3>
      <dl>
        {list("charges").map((charge, index) => <div key={index}>
          <dt>
            {label(String(charge.description ?? ""))}{" "}
            <small>{label(String(charge.category ?? ""))}</small>
          </dt>
          <dd>{money(charge.amount)}</dd>
        </div>)}
      </dl>
    </section>}
    {list("payments").length > 0 && <section className="approval-review-section">
      <h3>Payments</h3>
      <dl>
        {list("payments").map((payment, index) => <div key={index}>
          <dt>
            {label(String(payment.purpose ?? ""))} ·{" "}
            {label(String(payment.method ?? ""))}
            {payment.reference ? ` · ${label(String(payment.reference))}` : ""}
          </dt>
          <dd>{money(payment.amount)}</dd>
        </div>)}
      </dl>
    </section>}
    {list("adjustments").length > 0 && <section className="approval-review-section">
      <h3>Adjustments</h3>
      <dl>
        {list("adjustments").map((adjustment, index) => <div key={index}>
          <dt>
            {label(String(adjustment.transactionType ?? ""))} ·{" "}
            {label(String(adjustment.reason ?? ""))}
          </dt>
          <dd>
            {adjustment.direction === "credit" ? "-" : "+"}
            {money(adjustment.amount)}
          </dd>
        </div>)}
      </dl>
    </section>}
  </Modal>;
}
