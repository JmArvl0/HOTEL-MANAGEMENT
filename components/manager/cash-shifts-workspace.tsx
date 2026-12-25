"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Banknote, Calculator, CheckCircle2, ChevronDown, ClipboardCheck, Clock3, History, RefreshCw, Scale, Wallet } from "lucide-react";
import CashCountPanel, { type CashCountPresentation } from "./cash-count-panel";
import CashCloseNextSteps from "./cash-close-next-steps";
import { Modal } from "@/components/ui/Modal";
import { ModalChips, ModalNote, ModalRows, ModalTimeline } from "@/components/ui/modal-parts";
import { HotelPdfDownload } from "@/components/ui/hotel-pdf-download";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { canOperateCashShift, canReconcileFinancials } from "@/lib/permissions";
import { cashDate, cashDifference, cashDuration, cashExpected, cashMoney, cashNumber, selectCashShifts, shiftCashBasis, type CashRecord } from "@/lib/cash-shift-display";
import type { CashDrawerLedger } from "@/lib/accounting";
import { CashHandovers } from "./cash-handovers";
import { CashHistory, emptyFilters, shortId, stateLabel, text } from "./cash-history";
import { ModuleSummaryCards } from "./module-summary-cards";
import type { Role } from "@/lib/types";
import "./cash-shifts-workspace.css";


/** One shift from open to reconciled, in the order it happened. */
function shiftStory(shift: CashRecord) {
  const open = shift.status === "open", reconciled = shift.status === "reconciled";
  const difference = cashDifference(shift.variance);
  return [
    { title: "Opened", value: cashMoney(shift.opening_amount), text: `${cashDate(shift.opened_at)} · Opening float` },
    { title: "Net collected", value: cashMoney(shift.collected), text: "Payments in, less cash refunds" },
    open ? { title: "Count and close", text: "The drawer is still open", open: true }
      : { title: "Counted", value: cashMoney(shift.actual_cash), text: <>{cashDate(shift.closed_at)}<br /><span>{text(shift.close_notes, "No close note supplied")}</span></> },
    !open && { title: reconciled ? "Reconciled" : "Reconcile", open: !reconciled,
      value: difference.amount ? `${difference.label} ${cashMoney(difference.amount)}` : difference.label,
      text: reconciled ? <>{cashDate(shift.reconciled_at)}<br /><span>{text(shift.reconciliation_notes, "No reconciliation note supplied")}</span></> : "Waiting for a Manager" },
  ].filter(step => step !== false);
}

type Props = {
  ledger: CashDrawerLedger | null; actorId: string; role: Role;
  search: string; setSearch: (value: string) => void;
  onOpen: () => void; onRefresh: () => void;
  onOpenHandovers: (id?: string) => void;
  onCreateHandover: (shift: CashRecord) => void;
  onOpenReport: (date: string) => void;
  refreshError?: string;
};
function CashMovements({ shift, ledger, onCurrent }: { shift: CashRecord; ledger: CashDrawerLedger; onCurrent?: () => void }) {
  const rows = useMemo(() => ledger.transactions.filter(row => row.cash_shift_id === shift.id)
    .sort((a, b) => (Date.parse(String(b.created_at)) || 0) - (Date.parse(String(a.created_at)) || 0)), [shift, ledger.transactions]);
  const page = useTablePagination(rows);
  return <section className="si-box cash-movements" aria-labelledby="cash-movements-heading">
    <header className="si-heading">
      <h2 id="cash-movements-heading"><History size={17} aria-hidden="true" />Cash activity</h2>
      <small>{shift.status === "open" ? "Current" : "Recorded"} · #{shortId(shift)} · {rows.length} linked · Manila time</small>
      {onCurrent && <button className="si-link" onClick={onCurrent}>Return to {ledger.cashShifts.some(row => row.status === "open") ? "current drawer" : "latest shift"}</button>}
    </header>
    {rows.length ? page.rows.map(row => {
      const amount = cashNumber(row.amount);
      const payout = row.purpose === "refund";
      const paid = row.status === "paid";
      return <details key={String(row.id)} className="cash-movement">
        <summary>
          <span className="cash-movement-label">
            <strong>{payout ? "Cash payout" : "Cash received"}</strong>
            <small>{text(row.reference, text(row.received_by_name, text(row.method, "Cash")))}</small>
          </span>
          <time>{cashDate(row.created_at)}</time>
          <span className="cash-tag" data-tone={paid ? "good" : "warn"}>{text(row.status).replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase())}</span>
          <strong data-tone={!paid ? undefined : payout ? "warn" : "good"}>{paid && amount !== null ? payout ? "−" : "+" : ""}{cashMoney(amount)}</strong>
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <dl className="cash-facts">
          <div><dt>Recorded by</dt><dd>{text(row.received_by_name)}</dd></div>
          <div><dt>Reservation</dt><dd>{text(row.reservation_id)}</dd></div>
          <div><dt>Method</dt><dd>{text(row.method)}</dd></div>
          <div><dt>Cash basis</dt><dd>{paid ? "Included" : "Excluded"}</dd></div>
        </dl>
      </details>;
    }) : <p className="cash-empty">No payment records are linked to this drawer.</p>}
    <TablePagination {...page} onPageChange={page.setPage} noun="cash movements" note="Only paid, linked records enter the cash basis." />
  </section>;
}

const FINDINGS = ["Wrong change.", "Missing receipt.", "Counting error.", "Still checking."].map(value => ({ value, label: value.slice(0, -1) }));

function ReconciliationDialog({ shift, onClose, onRefresh, onSaved }: { shift: CashRecord; onClose: () => void; onRefresh: () => void; onSaved: (message: string) => void }) {
  const formId = useId();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const difference = cashDifference(shift.variance);
  const hasVariance = difference.amount !== 0;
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
  const missing = hasVariance && difference.amount !== null;
  const expected = cashNumber(shift.expected_cash) ?? 0, counted = cashNumber(shift.actual_cash) ?? 0;
  const label = missing ? `${difference.label.replace(" by", "")} ${cashMoney(difference.amount)}` : difference.label;
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={counted < expected ? "Why is this shift short?" : counted > expected ? "Why is this shift over?" : "Reconcile cash shift"} description={`Shift #${shortId(shift)} · ${text(shift.staff_name)}`} initialFocusRef={input} aside={<>
    <h3>What stays on record</h3>
    <p className="modal-aside-value">{label}</p>
    <p data-tone={hasVariance ? "warn" : "ok"}>Reconciling records the difference. Guest payments and the original count do not change.</p>
    <p className="modal-aside-quote"><strong>{text(shift.staff_name)} wrote</strong><br />{text(shift.close_notes, "No close note")}</p>
    {notes.trim() && <p className="modal-aside-quote"><strong>Your note</strong><br />{notes.trim()}</p>}
  </>} className="cash-count-dialog" closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy} footer={<div className="btn-row"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form={formId} className="btn btn-primary" disabled={busy}>{busy ? "Recording…" : missing ? `Reconcile with ${label.toLowerCase()}` : "Reconcile shift"}</button></div>}>
    <form id={formId} className="modal-stack" onSubmit={submit}>
      <dl className="cash-compare">
        {([["Expected", shift.expected_cash, counted > expected], ["Counted", shift.actual_cash, counted < expected]] as const).map(([name, value, gap]) =>
          <div key={name}><dt>{name}</dt><dd>{cashMoney(value)}</dd><i aria-hidden="true" data-gap={gap || undefined} /></div>)}
      </dl>
      {missing && <p className="cash-count-help">The gap is drawn larger than it is so you can see it.</p>}
      {hasVariance && <ModalChips label="Your finding" disabled={busy} options={FINDINGS} value={FINDINGS.find(item => notes.startsWith(item.value))?.value ?? null}
        onChange={value => { setError(""); setNotes(current => {
          const old = FINDINGS.find(item => current.startsWith(item.value));
          return value + (old ? current.slice(old.value.length) : current && ` ${current}`);
        }); }} />}
      <label className="modal-field">Reconciliation notes{hasVariance ? " (required)" : " (optional)"}<textarea ref={input} rows={3} maxLength={400} required={hasVariance} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)} /></label>
      {error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
    </form>
  </Modal>;
}

function DrawerSummary({ current, count, pending, reviewing, onReview, onDetail, onOpen, now, onReconcile }: {
  current: CashRecord | null; count: CashCountPresentation; pending: number; reviewing: boolean; now: number;
  onReview: () => void; onDetail: (id: string) => void; onOpen?: () => void; onReconcile?: (shift: CashRecord) => void;
}) {
  const active = current?.status === "open";
  const privateCount = active && !count.mayClose;
  const counted = active ? privateCount ? null : count.counted : current?.actual_cash;
  const variance = active ? privateCount ? null : count.variance : current?.variance;
  const diff = cashDifference(variance);
  const expected = active ? count.expected : current?.expected_cash;
  const action = active ? count.mayClose ? { label: count.action, run: count.review }
    : { label: "View drawer", run: () => onDetail(String(current.id)) }
    : onOpen ? { label: "Open cash shift", run: onOpen }
    : current?.status === "closed" && onReconcile ? { label: "Reconcile latest shift", run: () => onReconcile(current) }
    : pending ? { label: "Review closed shifts", run: onReview } : null;
  return <>
    <header className="cash-status-line" id="shared-drawer-count">
      <div>
        <div className="cash-title-line">
          <h2>{active ? "Current shift" : current ? "Latest closed shift" : "No open shift"}</h2>
          {current && <span className="cash-tag" data-tone={active ? "good" : "info"}>{stateLabel(current)}</span>}
          {current && <span className="cash-muted">#{shortId(current)}</span>}
        </div>
        {current && <p>{text(current.staff_name, "Staff name unavailable")} · {text(current.location, "Shared drawer")} · Opened {cashDate(current.opened_at)} · {cashDuration(current, now)}</p>}
        {!active && <p>No drawer is open. Cash payments require an open drawer.</p>}
        {privateCount && <p>{text(current.staff_name, "The opener")} owns this drawer. Only the opener, day-close Manager or Owner can close it.</p>}
      </div>
      {action && <button className="si-button primary cash-drawer-action" disabled={count.busy} onClick={action.run}>
        <Calculator size={16} aria-hidden="true" />{action.label}
      </button>}
    </header>
    {current && <ModuleSummaryCards layout="amounts" ariaLabel="Cash count comparison" activeQueue={reviewing ? "closed" : undefined} onSelect={onReview} cards={[
      { label: "Expected cash", value: cashMoney(expected), icon: Wallet, tone: "active", hint: active ? "Float + net collected" : "Recorded at close" },
      { label: "Counted cash", value: privateCount ? "Private" : counted == null && active && !count.countUnavailable ? "Not counted" : cashMoney(counted),
        icon: Banknote, tone: "today", hint: privateCount ? "Opener’s count" : active ? count.countHint : "Recorded at close" },
      { label: "Difference", value: cashMoney(variance), hint: diff.label, icon: Scale,
        tone: diff.amount === null ? "today" : diff.amount === 0 ? "done" : "attention" },
      { label: "Awaiting review", value: pending, icon: Clock3, tone: pending ? "attention" : "done",
        hint: pending ? "View closed shifts" : "No shifts pending", queue: pending ? "closed" : undefined },
    ]} />}
    {active && expected === null && <p role="alert" className="cash-notice">Expected cash unavailable. Refresh the ledger before closing.</p>}
  </>;
}

export default function CashShiftsWorkspace({ ledger, actorId, role, search, setSearch, onOpen, onRefresh, onOpenHandovers, onCreateHandover, onOpenReport, refreshError = "" }: Props) {
  const [view, setView] = useState<"cash" | "shift">("cash");
  const [historyJump, setHistoryJump] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [movementId, setMovementId] = useState<string | null>(null);
  const [reconcileId, setReconcileId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [refresh, setRefresh] = useState(0);
  const activityRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLElement>(null);
  const mayReconcile = canReconcileFinancials(role);
  const mayOpen = canOperateCashShift(role);
  const { active, latestClosed } = useMemo(() => selectCashShifts(ledger?.cashShifts ?? []), [ledger?.cashShifts]);
  const current = active ?? latestClosed;
  const basis = useMemo(() => current && ledger ? shiftCashBasis(current, ledger.transactions) : null, [current, ledger]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  if (!mayOpen && !mayReconcile) return <section className="cash-workspace"><p>Cash handling access required.</p></section>;
  if (!ledger) return <section className="cash-workspace si-workspace si-box si-body"><h1>Cash &amp; Shifts</h1><p>The financial ledger is unavailable. No current drawer balance can be confirmed.</p><button className="si-button" onClick={onRefresh}>Retry ledger</button></section>;
  const detail = ledger.cashShifts.find(row => row.id === detailId);
  const reconcile = ledger.cashShifts.find(row => row.id === reconcileId && row.status === "closed");
  const movement = ledger.cashShifts.find(row => row.id === movementId) ?? current;
  const pending = ledger.cashShifts.filter(row => row.status === "closed").length;
  const saved = (result?: string) => { if (result) setMessage(result); onRefresh(); };
  const openReconcile = (row: CashRecord) => { setDetailId(null); setReconcileId(String(row.id)); };
  const showActivity = (id: string | null) => {
    setMovementId(id);
    requestAnimationFrame(() => jumpTo(activityRef.current));
  };
  const cash = view === "cash";
  return <div className="cash-workspace si-workspace">
    <header className="si-title">
      <h1>Cash &amp; Shifts</h1>
      <button className="si-button" aria-label="Refresh cash ledger" onClick={() => { setRefresh(n => n + 1); onRefresh(); }}>
        <RefreshCw size={15} aria-hidden="true" />Refresh
      </button>
    </header>
    <div className="cash-workspace-tabs" role="tablist" aria-label="Cash and shift operations" onKeyDown={event => {
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const first = event.key === "Home" || (event.key !== "End" && !cash);
      setView(first ? "cash" : "shift");
      event.currentTarget.querySelectorAll("button")[first ? 0 : 1].focus();
    }}>
      <button type="button" role="tab" id="cash-drawer-tab" aria-controls="cash-drawer-panel" tabIndex={cash ? 0 : -1} aria-selected={cash} onClick={() => setView("cash")}><Banknote size={17} aria-hidden="true" />Cash drawer</button>
      <button type="button" role="tab" id="cash-shift-tab" aria-controls="cash-shift-panel" tabIndex={cash ? -1 : 0} aria-selected={!cash} onClick={() => setView("shift")}><ClipboardCheck size={17} aria-hidden="true" />Shift handover</button>
    </div>
    {message && <p className="cash-feedback" role="status"><CheckCircle2 size={18} aria-hidden="true" />{message}</p>}
    {refreshError && <p className="cash-notice" role="alert">Refresh failed: {refreshError} Values below are from the last successful ledger read.</p>}
    <div id="cash-drawer-panel" role="tabpanel" aria-labelledby="cash-drawer-tab" hidden={!cash}>
      <div className="cash-stack">
        <CashCountPanel ledger={ledger} actorId={actorId} role={role} onSaved={saved} onStale={onRefresh} renderWorkspace={count =>
          <DrawerSummary current={current} count={count} pending={pending} reviewing={filters.status === "closed"}
            onReview={() => { setSearch(""); setFilters({ ...emptyFilters, status: "closed" }); setHistoryJump(n => n + 1); requestAnimationFrame(() => jumpTo(historyRef.current)); }}
            onOpen={mayOpen ? onOpen : undefined} onDetail={setDetailId} now={now} onReconcile={mayReconcile ? openReconcile : undefined} />
        } />
        {current && basis && <div className="cash-basis si-box">
          <dl className="cash-facts">
            <div><dt>Opening float</dt><dd>{cashMoney(current.opening_amount)}</dd></div>
            <div><dt>Cash received</dt><dd>{basis.incoming === null ? "—" : "+" + cashMoney(basis.incoming)}</dd></div>
            <div><dt>Cash payouts</dt><dd>{basis.outgoing === null ? "—" : "−" + cashMoney(basis.outgoing)}</dd></div>
          </dl>
          {(!active || mayReconcile || current.staff_user_id === actorId) && <button className="si-link" onClick={() => setDetailId(String(current.id))}>Full record</button>}
          {!basis.agrees && <p className="cash-notice" role="alert">The payment breakdown differs from this snapshot. Refresh to verify the recorded balance.</p>}
        </div>}
      </div>
    </div>
    <div id="cash-shift-panel" role={cash ? undefined : "tabpanel"} aria-labelledby={cash ? undefined : "cash-shift-tab"}>
      <CashHandovers key={`${actorId}:${role}:${refresh}`} actorId={actorId} activeId={active?.id} now={now} preview={cash} onOpen={onOpenHandovers} />
    </div>
    <div hidden={!cash}>
      <div className="cash-stack">
        {latestClosed && !detail && <details className="cash-next-steps-disclosure si-box">
          <summary>Review closed drawer follow-up and daily report<ChevronDown size={17} aria-hidden="true" /></summary>
          <CashCloseNextSteps key={String(latestClosed.id)} shift={latestClosed} role={role} onCreateHandover={onCreateHandover} onOpenHandovers={onOpenHandovers} onOpenReport={onOpenReport} />
        </details>}
        {movement && <div className="cash-activity" ref={activityRef} tabIndex={-1}>
          <CashMovements key={String(movement.id)} shift={movement} ledger={ledger} onCurrent={movement !== current ? () => showActivity(null) : undefined} />
        </div>}
        <CashHistory key={historyJump} ledger={ledger} historyRef={historyRef} search={search}
          setSearch={setSearch} filters={filters} setFilters={setFilters} onDetail={setDetailId} onActivity={showActivity}
          onReconcile={mayReconcile ? openReconcile : undefined} />
      </div>
    </div>
    <Modal isOpen={Boolean(detail)} onClose={() => setDetailId(null)} title={detail ? `${text(detail.staff_name)}’s shift` : "Cash shift"} description={detail ? `${text(detail.location)} · Shift #${shortId(detail)} · ${stateLabel(detail)}` : undefined} className="cash-count-dialog" size="lg"
      aside={detail && <>
        <h3>Expected cash</h3>
        <p className="modal-aside-value">{cashMoney(detail.status === "open" ? cashExpected(detail.opening_amount, detail.collected) : detail.expected_cash)}</p>
        <ModalRows rows={[["Opening float", cashMoney(detail.opening_amount)], detail.status !== "open" && ["Counted", cashMoney(detail.actual_cash)],
          detail.status !== "open" && ["Difference", cashMoney(detail.variance)], ["Full shift ID", String(detail.id)]]} />
      </>}
      footer={detail && <div className="btn-row">
        {typeof detail.closed_at === "string" && detail.closed_at && (detail.status === "closed" || detail.status === "reconciled") && <HotelPdfDownload kind="cash-shift-close" id={String(detail.id)} label="Shift summary PDF" />}
        <button className="btn btn-secondary" onClick={() => { setDetailId(null); showActivity(String(detail.id)); }}>View cash movements</button>
        {detail.status === "closed" && mayReconcile && <button className="btn btn-primary" onClick={() => openReconcile(detail)}>Reconcile shift</button>}
      </div>}>
      {detail && <div className="modal-stack">
        <ModalTimeline steps={shiftStory(detail)} />
        {detail.status !== "open" && <CashCloseNextSteps shift={detail} role={role} onCreateHandover={onCreateHandover} onOpenHandovers={onOpenHandovers} onOpenReport={onOpenReport} />}
      </div>}
    </Modal>

    {reconcile && mayReconcile && <ReconciliationDialog key={`reconcile:${String(reconcile.id)}`} shift={reconcile} onClose={() => setReconcileId(null)} onRefresh={onRefresh} onSaved={setMessage} />}
  </div>;
}

function jumpTo(node: HTMLElement | null) {
  node?.scrollIntoView?.({ block: "start", behavior: "instant" });
  node?.focus({ preventScroll: true });
}
