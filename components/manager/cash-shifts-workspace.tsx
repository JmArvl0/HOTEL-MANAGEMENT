"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { Fragment, useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, Check, ChevronDown, Circle, ClipboardCheck, Clock3, FileText, RefreshCw, Search, ShieldCheck, TriangleAlert } from "lucide-react";
import CashCountPanel, { type CashCountPresentation } from "./cash-count-panel";
import CashCloseNextSteps from "./cash-close-next-steps";
import { Modal } from "@/components/ui/Modal";
import { HotelPdfDownload } from "@/components/ui/hotel-pdf-download";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { canOperateCashShift, canReconcileFinancials } from "@/lib/permissions";
import { cashDate, cashDifference, cashDuration, cashMoney, cashNumber, filterCashHistory, selectCashShifts, shiftCashBasis, type CashRecord } from "@/lib/cash-shift-display";
import type { CashDrawerLedger } from "@/lib/accounting";
import type { OperationalStaff, ShiftHandover } from "@/lib/operations";
import type { Role } from "@/lib/types";
import "./cash-shifts-workspace.css";
import "./cash-shifts-premerge.css";
import "./cash-shifts-approved.css";

type Props = {
  ledger: CashDrawerLedger | null; actorId: string; role: Role;
  search: string; setSearch: (value: string) => void;
  onOpen: () => void; onRefresh: () => void;
  onOpenHandovers: (id?: string) => void;
  onCreateHandover: (shift: CashRecord) => void;
  onOpenReport: (date: string) => void;
  refreshError?: string;
};
const text = (value: unknown, fallback = "Not supplied") => typeof value === "string" && value.trim() ? value.replaceAll("_", " ") : fallback;
const shortId = (row: CashRecord) => String(row.id).slice(0, 8);
const stateLabel = (row: CashRecord) => row.status === "open" ? "Open" : row.status === "closed" ? "Awaiting reconciliation" : row.status === "reconciled" ? "Reconciled" : "Status unavailable";

function Comparison({ expected, counted, variance, draft }: { expected: unknown; counted: unknown; variance: unknown; draft: boolean }) {
  const difference = cashDifference(variance);
  return <dl className="cash-comparison" aria-label="Cash count comparison">
    <div className="cash-expected"><dt>Expected cash</dt><dd className={cashMoney(expected).length > 12 ? "cash-long-money" : undefined}>{cashMoney(expected)}</dd><small>{draft ? "Opening float + net cash collected" : "Recorded at close"}</small></div>
    <div><dt>Counted cash</dt><dd className={cashMoney(counted).length > 12 ? "cash-long-money" : undefined}>{cashMoney(counted)}</dd><small>{cashNumber(counted) === null ? "No physical count supplied" : draft ? "Independent count · draft" : "Recorded at close"}</small></div>
    <div className={`cash-difference cash-${difference.tone}`}><dt>{difference.label}</dt><dd className={cashMoney(difference.amount).length > 12 ? "cash-long-money" : undefined}>{cashMoney(difference.amount)}</dd><small>{difference.amount === null ? "A physical count is required" : difference.amount === 0 ? "No cash difference" : draft ? "Explanation required before close" : "Original difference retained"}</small></div>
  </dl>;
}

function Lifecycle({ shift, counted }: { shift: CashRecord; counted: number | null }) {
  const current = shift.status === "reconciled" ? 5 : shift.status === "closed" ? 4 : counted === null ? 1 : 2;
  return <ol className="cash-lifecycle" aria-label="Cash shift lifecycle">{["Opened", "Cash activity", "Count", "Close", "Reconcile"].map((step, index) =>
    <li key={step} className={index < current ? "cash-step-complete" : undefined} aria-current={index === current ? "step" : undefined}>
      {index < current ? <Check size={13} aria-hidden="true" /> : <Circle size={10} aria-hidden="true" />}<span>{step}</span>
    </li>)}
  </ol>;
}

function CashMovements({ shift, ledger, onCurrent }: { shift: CashRecord; ledger: CashDrawerLedger; onCurrent?: () => void }) {
  const rows = [...shiftCashBasis(shift, ledger.transactions).linked].sort((a, b) => (Date.parse(String(b.created_at)) || 0) - (Date.parse(String(a.created_at)) || 0));
  const page = useTablePagination(rows);
  return <section className="cash-surface cash-movements" aria-labelledby="cash-movements-heading">
    <header className="cash-panel-heading"><div><span className="cash-eyebrow">{shift.status === "open" ? "CURRENT DRAWER" : "RECORDED DRAWER"}</span><h2 id="cash-movements-heading">Cash activity</h2><p>Linked paid movements only · Manila time · #{shortId(shift)}</p></div><span className="cash-status">{rows.length} linked record{rows.length === 1 ? "" : "s"}</span>{onCurrent && <button className="cash-text-action" onClick={onCurrent}>Return to current drawer</button>}</header>
    {rows.length ? <div className="cash-movement-list" role="list">{page.rows.map(row => {
      const amount = cashNumber(row.amount);
      const payout = row.purpose === "refund";
      return <article className="cash-movement" role="listitem" key={String(row.id)}><span className={`cash-movement-icon ${payout ? "cash-movement-out" : ""}`} aria-hidden="true">{payout ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}</span><div className="cash-movement-copy"><strong>{payout ? "Cash payout" : "Cash received"}</strong><small>{text(row.received_by_name)} · {text(row.reference)} · {text(row.method)} · Reservation {text(row.reservation_id)}</small><small>{text(row.status)} · {row.status === "paid" ? "Included in cash basis" : "Not included in cash basis"}</small></div><time>{cashDate(row.created_at)}</time><b className={payout ? "cash-movement-negative" : undefined}>{amount === null ? "—" : `${payout ? "−" : "+"}${cashMoney(amount)}`}</b></article>;
    })}</div> : <p className="cash-empty">No payment records are linked to this drawer in the ledger.</p>}
    <p className="cash-table-note">Cash out includes paid refunds linked to this drawer. Recorded by identifies the staff member who entered the payment or payout.</p>
    <TablePagination {...page} onPageChange={page.setPage} noun="cash movements" note="Only paid, linked records enter the cash basis." />
  </section>;
}

function ReconciliationDialog({ shift, onClose, onRefresh, onSaved }: { shift: CashRecord; onClose: () => void; onRefresh: () => void; onSaved: (message: string) => void }) {
  const formId = useId();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const hasVariance = cashNumber(shift.variance) !== 0;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (hasVariance && notes.trim().length < 3) { setError("Explain the recorded variance before reconciling this shift."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetchPublic(`/api/accounting/cash-shifts/${shift.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reconcile", notes: notes.trim() || undefined }) });
      const body = await readResponse(response);
      if (!response.ok) { if (response.status === 409) onRefresh(); throw new Error(body.error || "Unable to reconcile. Your note is preserved; retry."); }
      onSaved(`Shift #${shortId(shift)} reconciled. Its recorded variance remains ${cashMoney(shift.variance)}.`); onClose(); onRefresh();
    } catch (cause) { setError(userMessage(cause, "Unable to reconcile. Retry.")); }
    finally { setBusy(false); }
  }
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="Reconcile cash shift" description={`Shift #${shortId(shift)} · Accounting review`} initialFocusRef={input} className="cash-count-dialog" closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy} footer={<div className="btn-row"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form={formId} className="btn btn-primary" disabled={busy}>{busy ? "Recording reconciliation…" : "Record reconciliation"}</button></div>}>
    <Comparison expected={shift.expected_cash} counted={shift.actual_cash} variance={shift.variance} draft={false} />
    <form id={formId} className="hms-cash-count" onSubmit={submit}><p>Review records the difference without changing guest payments or the original count.</p><label>Reconciliation notes{hasVariance ? " (required)" : " (optional)"}<textarea ref={input} rows={3} maxLength={400} required={hasVariance} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)} /></label>{error && <p role="alert">{error}</p>}</form>
  </Modal>;
}

export default function CashShiftsWorkspace({ ledger, actorId, role, search, setSearch, onOpen, onRefresh, onOpenHandovers, onCreateHandover, onOpenReport, refreshError = "" }: Props) {
  const [view, setView] = useState<"cash" | "shift">("cash");
  const [status, setStatus] = useState("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [expandedShift, setExpandedShift] = useState<{ id: string; search: string } | null>(null);
  const [movementId, setMovementId] = useState<string | null>(null);
  const [reconcileId, setReconcileId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [handovers, setHandovers] = useState<{ staff: OperationalStaff[]; handovers: ShiftHandover[] } | null>(null);
  const [handoverError, setHandoverError] = useState("");
  const [handoverRetry, setHandoverRetry] = useState(0);
  const historyRef = useRef<HTMLElement>(null);
  const allowed = canOperateCashShift(role), mayReconcile = canReconcileFinancials(role);
  const { active, latestClosed } = selectCashShifts(ledger?.cashShifts ?? []);
  const current = active ?? latestClosed;
  const matching = filterCashHistory(ledger?.cashShifts ?? [], search, status);
  const history = useTablePagination(matching);
  const detail = ledger?.cashShifts.find(row => row.id === detailId);
  const reconcile = ledger?.cashShifts.find(row => row.id === reconcileId && row.status === "closed");
  const movement = ledger?.cashShifts.find(row => row.id === movementId) ?? current;
  const pending = ledger?.cashShifts.filter(row => row.status === "closed") ?? [];

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    let live = true;
    async function load() {
      try {
        const response = await fetchPublic("/api/staff/handovers", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (!response.ok || !Array.isArray(body.data?.handovers) || !Array.isArray(body.data?.staff)) throw new Error(body.error || "Unable to load cash handovers.");
        if (live) { setHandovers(body.data); setHandoverError(""); }
      } catch (cause) { if (live && !controller.signal.aborted) setHandoverError(userMessage(cause, "Unable to load handovers.")); }
    }
    void load();
    return () => { live = false; controller.abort(); };
  }, [allowed, actorId, role, handoverRetry]);

  const openHistory = useCallback(() => {
    setStatus("closed"); setSearch(""); setExpandedShift(null); history.setPage(1);
    historyRef.current?.scrollIntoView?.({ block: "start", behavior: "instant" }); historyRef.current?.focus();
  }, [history, setSearch]);
  if (!allowed) return <section className="cash-workspace"><p>Cash handling access required.</p></section>;
  if (!ledger) return <section className="cash-workspace cash-surface"><h1>Cash &amp; Shifts</h1><p>The financial ledger is unavailable. No current drawer balance can be confirmed.</p><button className="cash-button" onClick={onRefresh}>Retry ledger</button></section>;

  const basis = current ? shiftCashBasis(current, ledger.transactions) : null;
  const linkedHandovers = handovers?.handovers.filter(row => row.source_type === "cash_shift") ?? [];
  const outstandingHandovers = linkedHandovers.filter(row => !row.resolved_at).sort((a, b) =>
    Number(!b.acknowledged_at && b.follow_up_user_id === actorId) - Number(!a.acknowledged_at && a.follow_up_user_id === actorId)
    || Number(b.source_id === active?.id) - Number(a.source_id === active?.id));
  const personalPending = outstandingHandovers.filter(row => !row.acknowledged_at && row.follow_up_user_id === actorId);
  const featuredHandover = outstandingHandovers[0];
  const nameOf = (id: string) => handovers?.staff.find(person => person.id === id)?.name ?? "Staff name not supplied";
  const filter = (value: string) => { setStatus(value); setExpandedShift(null); history.setPage(1); };
  const saved = (result?: string) => { if (result) setMessage(result); onRefresh(); };
  const openReconcile = (row: CashRecord) => { setDetailId(null); setReconcileId(String(row.id)); };

  return <div className="cash-workspace">
    {message && <p className="cash-feedback" role="status">{message}</p>}
    <CashCountPanel ledger={ledger} actorId={actorId} role={role} onSaved={saved} onStale={onRefresh} renderWorkspace={(count: CashCountPresentation) => {
      const counted = active ? count.mayClose ? count.counted : null : current?.actual_cash;
      const variance = active ? count.mayClose ? count.variance : null : current?.variance;
      const difference = cashDifference(variance);
      const primary = active ? { label: count.mayClose ? "Review count & close" : "View drawer details", action: count.mayClose ? count.review : () => setDetailId(String(active.id)) }
        : latestClosed?.status === "closed" && mayReconcile ? { label: "Reconcile latest shift", action: () => openReconcile(latestClosed) } : { label: "Open cash shift", action: onOpen };
      return <>
        <header className="cash-workspace-heading"><div><span className="cash-eyebrow">{role === "accounting" ? "ACCOUNTING VIEW" : "FRONT DESK VIEW"}</span><h1>Cash &amp; shift operations</h1><p>A clear path from drawer activity to count, close, and handover.</p>{refreshError && <p className="cash-refresh-error" role="alert">Refresh failed: {refreshError} Values below are from the last successful ledger read.</p>}</div><div className="cash-heading-actions"><button className="cash-icon-action" aria-label="Refresh cash ledger" onClick={onRefresh}><RefreshCw size={17} aria-hidden="true" /></button></div></header>
        <div className="cash-workspace-tabs" role="tablist" aria-label="Cash and shift operations"><button type="button" role="tab" id="cash-drawer-tab" aria-controls="cash-drawer-panel" aria-selected={view === "cash"} onClick={() => setView("cash")}><Banknote size={17} aria-hidden="true" />Cash drawer</button><button type="button" role="tab" id="cash-shift-tab" aria-controls="cash-shift-panel" aria-selected={view === "shift"} onClick={() => setView("shift")}><ClipboardCheck size={17} aria-hidden="true" />Shift handover</button></div>
        {view === "cash" && <div id="cash-drawer-panel" role="tabpanel" aria-labelledby="cash-drawer-tab" className="cash-drawer-panel">
        <div className="cash-attention"><TriangleAlert size={17} aria-hidden="true" /><div>
          <p>{active ? !count.mayClose ? `${text(active.staff_name, "The opener")} owns this drawer. Only the opener or Accounting can close it.` : count.expected === null ? "Expected cash is unavailable. Refresh the ledger before closing." : count.counted === null ? "Count physical cash independently before closing the drawer." : difference.amount === 0 ? "Draft count agrees with expected cash. Review before closing." : `Draft count is ${cashMoney(difference.amount)} ${count.variance !== null && count.variance < 0 ? "short" : "over"}. Explain the difference before closing.` : "No drawer is open. Cash payments require an open drawer."}</p>
          {personalPending.length > 0 && !handoverError && <p>{personalPending.length} cash handover{personalPending.length === 1 ? " awaits" : "s await"} your acknowledgement in the recent authorized records.</p>}
        </div>{pending.length > 0 && <button className="cash-text-action" onClick={openHistory}>Review {pending.length} closed shift{pending.length === 1 ? "" : "s"}</button>}</div>
        <div className="cash-operational-grid">
          <div className="cash-current-stack">
            {current && <section className="cash-surface cash-current" aria-labelledby="cash-current-heading" id="shared-drawer-count">
              <div className="cash-section-heading"><div><span className="cash-eyebrow">{active ? "CURRENT SHARED DRAWER" : "LATEST RECORDED DRAWER"}</span><h2 id="cash-current-heading">{active ? "Current shift" : "Latest closed shift"}<span className="cash-title-id" aria-hidden="true"> · #{shortId(current)}</span></h2></div><span className={`cash-status ${active ? "cash-status-open" : current.status === "closed" ? "cash-status-review" : "cash-status-reconciled"}`}>{stateLabel(current)}</span></div>
              <div className="cash-person"><span className="cash-avatar" aria-hidden="true">{text(current.staff_name, "?").split(" ").slice(0, 2).map(part => part[0]).join("")}</span><div><h3>{text(current.staff_name, "Staff name not supplied")}</h3><p>Opened by · {text(current.location, "Location not supplied")} shared drawer</p></div></div>
              <div className="cash-shift-meta"><span>Shift #{shortId(current)}</span><span><Clock3 size={13} aria-hidden="true" />Opened {cashDate(current.opened_at)}</span><span>{cashDuration(current, now)}</span></div>
              {!active && <div className="cash-no-drawer"><h3>No drawer is open</h3><p>The latest recorded shift remains below for review. Start the next drawer with a physically counted opening float.</p></div>}
              {basis && !basis.agrees && <p className="cash-basis-warning">Payment breakdown differs from this ledger snapshot. Refresh to review it; {active ? "running expected uses the recorded net collections" : "closed expected cash remains the recorded amount"}.</p>}
              <Comparison expected={active ? count.expected : current.expected_cash} counted={counted} variance={variance} draft={Boolean(active)} />
              <div className="cash-count-context"><span>{active ? count.counted !== null && count.mayClose ? "Count draft · Not submitted" : "No recorded physical count yet" : `${stateLabel(current)} · Original count retained`}</span>{active && count.mayClose && <button className="cash-text-action" onClick={count.review}>Enter / edit physical count</button>}{!active && <button className="cash-text-action" onClick={() => setDetailId(String(current.id))}>View shift record</button>}</div>
              <dl className="cash-basis"><div><dt>Opening float</dt><dd>{cashMoney(current.opening_amount)}</dd></div><div><dt>Cash received</dt><dd>+{cashMoney(basis?.incoming)}</dd></div><div><dt>Cash payouts</dt><dd>−{cashMoney(basis?.outgoing)}</dd></div></dl>
              <div className="cash-drawer-foot"><div><strong>{active ? count.mayClose ? "Your next step" : "Current drawer" : "Next drawer"}</strong><p>{active ? count.mayClose ? count.counted === null ? "Enter a physical count before closing. The draft stays separate from recorded cash." : "Review the independent count before closing. Recorded payments stay unchanged." : "The opener holds this drawer. You can review its activity and recorded shifts." : "The last count is retained in history. Count the opening float when you start a new drawer."}</p></div><button className="cash-button cash-primary cash-drawer-action" onClick={primary.action} disabled={count.busy}>{primary.label}<ArrowRight size={16} aria-hidden="true" /></button></div>
              <Lifecycle shift={current} counted={cashNumber(counted)} />
              {active && count.mayClose && <p className="cash-draft-state" role="status">{count.draftStatus}</p>}
            </section>}
            {!current && <section className="cash-surface cash-current cash-current-empty"><span className="cash-eyebrow">CURRENT SHARED DRAWER</span><h2>No drawer is open</h2><p>Start the first drawer with a physically counted opening float. Cash activity and shift history will appear here after a drawer is recorded.</p><button className="cash-button cash-primary" onClick={onOpen}>Open cash shift <ArrowRight size={16} aria-hidden="true" /></button></section>}
            {latestClosed && !detail && <CashCloseNextSteps key={String(latestClosed.id)} shift={latestClosed} role={role} onCreateHandover={onCreateHandover} onOpenHandovers={onOpenHandovers} onOpenReport={onOpenReport} />}
          </div>
          <aside className="cash-reconciliation"><span className="cash-eyebrow">{mayReconcile ? "ACCOUNTING QUEUE" : "SHIFT READINESS"}</span><h2>{active ? count.counted === null ? "Count needed to close" : "Count ready for review" : pending.length ? `${pending.length} closed shift${pending.length === 1 ? "" : "s"} to review` : latestClosed ? "Latest shift reconciled" : "No review pending"}</h2><p>{active ? count.counted === null ? "The drawer is open. A physical count is still needed before it can close." : "Review the independent count before closing. Accounting will reconcile the recorded result." : latestClosed?.status === "reconciled" ? "Review is complete. Any recorded difference remains in the audit history." : "Closed shifts retain their physical count and variance for Accounting review."}</p><span className={`cash-status ${pending.length ? "cash-status-review" : "cash-status-reconciled"}`}>{active ? count.counted === null ? "Not counted" : "Draft count" : pending.length ? "Awaiting reconciliation" : "No pending review"}</span>{pending.length > 0 && <button className="cash-text-action" onClick={openHistory}>{pending.length} closed shift{pending.length === 1 ? "" : "s"} awaiting review</button>}</aside>
        </div></div>}
      </>;
    }} />

    {view === "shift" && <div id="cash-shift-panel" className="cash-shift-panel" role="tabpanel" aria-labelledby="cash-shift-tab"><section className="cash-surface cash-shift-primary" role="region" aria-label="Shift follow-up"><div className="cash-section-heading"><div><span className="cash-eyebrow">SHIFT FOLLOW-UP · {role === "accounting" ? "ACCOUNTING" : "FRONT DESK"}</span><h2>{featuredHandover ? "Follow-up for the next shift" : "No unresolved cash follow-up"}</h2></div><span className={`cash-status ${featuredHandover ? "cash-status-review" : ""}`}>{featuredHandover ? featuredHandover.acknowledged_at ? "Acknowledged · Unresolved" : "Needs acknowledgement" : "Current"}</span></div>{handoverError ? <p role="alert">Cash follow-up could not be confirmed: {handoverError} <button className="cash-text-action" onClick={() => setHandoverRetry(value => value + 1)}>Retry handovers</button></p> : !handovers ? <p role="status">Loading authorized handovers…</p> : <><p className="cash-shift-summary">{featuredHandover ? featuredHandover.summary : "The recent authorized records contain no unresolved cash handover. Older records are outside this list."}</p><div className="cash-shift-facts"><div><span>Responsible owner</span><strong>{featuredHandover ? nameOf(featuredHandover.follow_up_user_id) : "No owner assigned"}</strong></div><div><span>Source</span><strong>{featuredHandover ? `Cash shift #${featuredHandover.source_id.slice(0, 8)}` : "No open follow-up"}</strong></div><div><span>Next step</span><strong>{featuredHandover ? "Review in Operational Handover" : "Review the handover log"}</strong></div></div><button className="cash-text-action" onClick={() => onOpenHandovers(featuredHandover?.id)}>{featuredHandover ? "Read handover in log" : "View handovers"} <ArrowRight size={16} aria-hidden="true" /></button></>}</section><aside className="cash-surface cash-shift-boundary"><span className="cash-eyebrow">ACCOUNT BOUNDARY</span><h2>Cash is in your workspace</h2><p>Drawer actions stay in Cash &amp; Shifts. Operational follow-up stays in the handover module.</p><p className="cash-custody"><ShieldCheck size={16} aria-hidden="true" />Existing role permissions preserved.</p></aside></div>}

    {view === "cash" && <>
    {movement ? <CashMovements key={`movements:${String(movement.id)}`} shift={movement} ledger={ledger} onCurrent={active && movement.id !== active.id ? () => setMovementId(null) : undefined} /> : <section className="cash-surface"><header className="cash-panel-heading"><h2>Cash movements</h2></header><p className="cash-empty">Open a drawer to begin. No current-shift cash movements are available.</p></section>}

    <section className="cash-surface cash-handovers" aria-labelledby="cash-handover-heading"><header className="cash-panel-heading"><div><span className="cash-eyebrow">TEAM FOLLOW-UP</span><h2 id="cash-handover-heading">Handover is separate</h2></div><button className="cash-text-action" aria-label="Open operational handover" onClick={() => onOpenHandovers()}>View all</button></header><p className="cash-handover-intro">A drawer note can be handed to the next shift. It does not transfer cash custody or replace reconciliation.</p>
      {handoverError ? <div className="cash-empty" role="alert">Cash follow-up could not be confirmed: {handoverError} <button className="cash-text-action" onClick={() => setHandoverRetry(value => value + 1)}>Retry handovers</button></div> : !handovers ? <p className="cash-empty" role="status">Loading authorized handovers…</p> : <>
        {outstandingHandovers.length ? <ul className="cash-handover-list">{outstandingHandovers.slice(0, 1).map(row => <li key={row.id}><div className="cash-section-heading"><h3>{nameOf(row.submitted_by)} <ArrowRight size={14} aria-label="to" /> {nameOf(row.follow_up_user_id)}</h3><span className={`cash-status ${row.acknowledged_at ? "" : "cash-status-review"}`}>{row.acknowledged_at ? "Acknowledged · Unresolved" : "Awaiting acknowledgement"}</span></div><p>{row.summary}</p><small>{row.source_id === active?.id ? "Current drawer" : "Other cash shift"} · #{row.source_id.slice(0, 8)} · Submitted {cashDate(row.submitted_at)}</small><button className="cash-text-action" onClick={() => onOpenHandovers(row.id)}>View follow-up</button></li>)}</ul> : <p className="cash-empty">No unresolved cash follow-up appears in the recent authorized records. Older records are outside this list.</p>}
        <p className="cash-table-note">Recent 100 authorized handover records · {outstandingHandovers.length} unresolved / {linkedHandovers.length} visible cash handovers.</p>
      </>}<button className="cash-text-action cash-handover-preview" onClick={() => setView("shift")}>View shift handover <ArrowRight size={16} aria-hidden="true" /></button>
    </section>

    <section className="cash-history cash-surface" ref={historyRef} tabIndex={-1} aria-labelledby="cash-history-heading"><header className="cash-history-heading"><div><span className="cash-eyebrow">RECORDED DRAWERS</span><h2 id="cash-history-heading">Shift history</h2><p>Reconciliation state and counted difference remain distinct. {ledger.cashShifts.length} recorded shift{ledger.cashShifts.length === 1 ? "" : "s"}.</p></div><span className="cash-status">All dates</span></header><div className="cash-history-controls"><label className="cash-history-search"><Search size={17} aria-hidden="true" /><span className="cash-visually-hidden">Search shifts</span><input type="search" value={search} placeholder="Search shift or owner" onChange={e => { setSearch(e.target.value); setExpandedShift(null); history.setPage(1); }} /></label><label className="cash-history-filter">Status<select aria-label="Shift status" value={status} onChange={e => filter(e.target.value)}><option value="all">All shifts</option><option value="open">Open</option><option value="closed">Awaiting reconciliation</option><option value="reconciled">Reconciled</option></select></label>{(search || status !== "all") && <button className="cash-text-action" onClick={() => { setSearch(""); filter("all"); }}>Clear filters</button>}</div>
      <div className="cash-history-list">{history.rows.map(row => {
        const difference = cashDifference(row.status === "open" ? null : row.variance);
        const expected = row.status === "open" ? shiftCashBasis(row, ledger.transactions).expected : row.expected_cash;
        const expanded = expandedShift?.id === String(row.id) && expandedShift.search === search;
        return <Fragment key={String(row.id)}><button type="button" className="cash-history-toggle" onClick={() => setExpandedShift(expanded ? null : { id: String(row.id), search })} onKeyDown={event => { if (event.key === "Escape" && expanded) setExpandedShift(null); }} aria-label={`${expanded ? "Hide" : "View"} shift ${String(row.id)} details`} aria-expanded={expanded} aria-controls={`cash-shift-detail-${String(row.id)}`}><span><strong>#{shortId(row)}</strong><small>{text(row.staff_name, "Staff name not supplied")} · {cashDate(row.opened_at)}</small></span><span><small>Expected</small><strong>{cashMoney(expected)}</strong></span><span><small>Counted</small><strong>{row.status === "open" ? "Not recorded" : cashMoney(row.actual_cash)}</strong></span><span className={`cash-status ${row.status === "closed" ? "cash-status-review" : row.status === "reconciled" ? "cash-status-reconciled" : "cash-status-open"}`}>{stateLabel(row)}</span><span className="cash-history-cue">{expanded ? "Hide details" : "View details"}<ChevronDown size={18} aria-hidden="true" /></span></button><section id={`cash-shift-detail-${String(row.id)}`} className="cash-history-detail" data-open={expanded} role="region" aria-label={`Shift ${String(row.id)} details`} aria-hidden={!expanded} inert={!expanded}><div className="cash-history-detail-clip"><div className="cash-history-detail-card"><FileText size={19} aria-hidden="true" /><div className="cash-history-detail-copy"><span className="cash-history-eyebrow">SHIFT DETAILS</span><strong>Shift #{shortId(row)} · {stateLabel(row)}</strong><p>{difference.amount === null ? "Physical count has not been recorded." : difference.amount === 0 ? "Balanced · no recorded difference" : `${difference.label} ${cashMoney(difference.amount)} · original difference retained`}</p><dl><div><dt>Opening float</dt><dd>{cashMoney(row.opening_amount)}</dd></div><div><dt>Net collected</dt><dd>{cashMoney(row.collected)}</dd></div><div><dt>Recorded difference</dt><dd>{row.status === "open" ? "Not recorded" : cashMoney(row.variance)}</dd></div><div><dt>Review state</dt><dd>{stateLabel(row)}</dd></div></dl><p className="cash-history-note"><strong>Close note</strong>{text(row.close_notes, "No close note supplied")}</p><div className="cash-history-detail-actions"><button className="cash-button" onClick={() => setDetailId(String(row.id))} aria-label={`Open full record for shift ${String(row.id)}`}>Open full record</button><button className="cash-text-action" onClick={() => setMovementId(String(row.id))}>View cash movements</button>{row.status === "closed" && mayReconcile && <button className="cash-button cash-primary" onClick={() => openReconcile(row)} aria-label={`Reconcile shift ${String(row.id)}`}>Reconcile shift</button>}</div></div></div></div></section></Fragment>;
      })}{matching.length === 0 && <p className="cash-empty">{ledger.cashShifts.length ? "No shifts match these filters. Clear the search or change the status." : "No shifts have been recorded yet. Open the first drawer with a counted float."}</p>}<TablePagination {...history} onPageChange={page => { setExpandedShift(null); history.setPage(page); }} noun="matching shifts" note={`${ledger.cashShifts.length} recorded shifts. The current drawer stays visible regardless of filters.`} /></div>
      <p className="cash-history-total">Recorded net variance: <strong>{cashMoney(ledger.metrics.cashVariance)}</strong> · Total across the closed shifts shown in this workspace.</p>
      <p className="cash-custody"><ShieldCheck size={16} aria-hidden="true" />Only the opener or Accounting can close. Operational handover records follow-up, not a cash transfer.</p>
    </section></>}

    <Modal isOpen={Boolean(detail)} onClose={() => setDetailId(null)} title={detail ? `Cash shift #${shortId(detail)}` : "Cash shift"} className="cash-count-dialog" size="lg">
      {detail && typeof detail.closed_at === "string" && detail.closed_at && (detail.status === "closed" || detail.status === "reconciled") && <div className="btn-row">
        <HotelPdfDownload kind="cash-shift-close" id={String(detail.id)} label="Download shift summary PDF" className="cash-button" />
      </div>}
      {detail && <><p>{text(detail.staff_name)} · {text(detail.location)} · {stateLabel(detail)}</p><dl className="cash-detail-list">{[["Full shift ID", detail.id], ["Opened", cashDate(detail.opened_at)], ["Closed", detail.closed_at ? cashDate(detail.closed_at) : "Not closed"], ["Reconciled", detail.reconciled_at ? cashDate(detail.reconciled_at) : "Not reconciled"], ["Opening float", cashMoney(detail.opening_amount)], ["Net collected", cashMoney(detail.collected)], ["Expected cash", cashMoney(detail.status === "open" ? shiftCashBasis(detail, ledger.transactions).expected : detail.expected_cash)], ["Counted cash", detail.status === "open" ? "Not recorded" : cashMoney(detail.actual_cash)], ["Recorded variance", detail.status === "open" ? "Not recorded" : cashMoney(detail.variance)], ["Close notes", text(detail.close_notes, "No close note supplied")], ["Reconciliation notes", text(detail.reconciliation_notes, "No reconciliation note supplied")]].map(([label, value]) => <div key={String(label)}><dt>{String(label)}</dt><dd>{String(value)}</dd></div>)}</dl>{detail.status !== "open" && <CashCloseNextSteps shift={detail} role={role} onCreateHandover={onCreateHandover} onOpenHandovers={onOpenHandovers} onOpenReport={onOpenReport} />}<div className="btn-row"><button className="cash-button" onClick={() => { setMovementId(String(detail.id)); setDetailId(null); }}>View cash movements</button>{detail.status === "closed" && mayReconcile && <button className="cash-button cash-primary" onClick={() => openReconcile(detail)}>Reconcile shift</button>}</div></>}
    </Modal>

    {reconcile && mayReconcile && <ReconciliationDialog key={`reconcile:${String(reconcile.id)}`} shift={reconcile} onClose={() => setReconcileId(null)} onRefresh={onRefresh} onSaved={setMessage} />}
  </div>;
}
