"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ArrowRight, ArrowRightLeft, CheckCircle2, ChevronDown, History, ListFilter, LockKeyhole, LockKeyholeOpen, RefreshCw, Wallet } from "lucide-react";
import CashCountPanel, { type CashCountPresentation } from "./cash-count-panel";
import CashCloseNextSteps from "./cash-close-next-steps";
import { Modal } from "@/components/ui/Modal";
import { ModalChips, ModalNote, ModalRows, ModalTimeline } from "@/components/ui/modal-parts";
import { HotelPdfDownload } from "@/components/ui/hotel-pdf-download";
import { canOperateCashShift, canReconcileFinancials } from "@/lib/permissions";
import { cashDate, cashDifference, cashDuration, cashExpected, cashMoney, cashNumber, selectCashShifts, shiftCashBasis, type CashRecord } from "@/lib/cash-shift-display";
import type { CashDrawerLedger } from "@/lib/accounting";
import { CashHandovers } from "./cash-handovers";
import { CashHistory, emptyFilters, shortId, stateLabel, text } from "./cash-history";
import { CashActivity } from "./cash-activity";
import { CashCove } from "@/components/ui/cash-cove";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { Role } from "@/lib/types";
import "./cash-shifts-workspace.css";


/** One shift from open to reconciled, in the order it happened. */
function shiftStory(shift: CashRecord) {
  const open = shift.status === "open", reconciled = shift.status === "reconciled";
  const difference = cashDifference(shift.variance);
  return [
    { title: "Opening cash", value: cashMoney(shift.opening_amount), text: cashDate(shift.opened_at) },
    { title: "Net collected", value: cashMoney(shift.collected), text: "Payments less refunds" },
    open ? { title: "Physical count", text: "Pending close", open: true }
      : { title: "Counted", value: cashMoney(shift.actual_cash), text: <>{cashDate(shift.closed_at)}{Boolean(shift.close_notes) && <><br /><span>{text(shift.close_notes)}</span></>}</> },
    !open && { title: reconciled ? "Reconciled" : "Reconcile", open: !reconciled,
      value: difference.amount ? `${difference.label} ${cashMoney(difference.amount)}` : difference.label,
      text: reconciled ? <>{cashDate(shift.reconciled_at)}{Boolean(shift.reconciliation_notes) && <><br /><span>{text(shift.reconciliation_notes)}</span></>}</> : "Awaiting review" },
  ].filter(step => step !== false);
}

type Props = {
  ledger: CashDrawerLedger | null; actorId: string; role: Role;
  search: string; setSearch: (value: string) => void;
  onOpen: () => void; onRefresh: () => void;
  onOpenHandovers: (id?: string) => void;
  onCreateHandover: (shift: CashRecord) => void;
  onOpenReport: (date: string) => void;
  initialShiftId?: string;
  refreshError?: string;
};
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
  const variance = cashNumber(shift.variance);
  const label = missing ? `${difference.label.replace(" by", "")} ${cashMoney(difference.amount)}` : difference.label;
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={variance !== null && variance < 0 ? "Why is this shift short?" : variance !== null && variance > 0 ? "Why is this shift over?" : "Reconcile cash shift"} description={`Shift #${shortId(shift)} · ${text(shift.staff_name)}`} initialFocusRef={input} aside={<>
    <h3>Recorded difference</h3>
    <p className="modal-aside-value">{label}</p>
    <p>Guest payments and the original count stay unchanged.</p>
    {Boolean(shift.close_notes) && <p className="modal-aside-quote"><strong>Closing note</strong><br />{text(shift.close_notes)}</p>}
  </>} className="cash-count-dialog" closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy} footer={<div className="btn-row"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form={formId} className="btn btn-primary" disabled={busy}>{busy ? "Recording…" : missing ? `Reconcile ${cashMoney(difference.amount)} ${variance !== null && variance < 0 ? "shortage" : "overage"}` : "Reconcile shift"}</button></div>}>
    <form id={formId} className="modal-stack" onSubmit={submit}>
      <ModalRows rows={[["Expected", cashMoney(shift.expected_cash)], ["Counted", cashMoney(shift.actual_cash)]]} />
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

function DrawerSummary({ current, count, onDetail, onOpen, onReconcile, basis, onActivity, onReview, pending }: {
  basis: ReturnType<typeof shiftCashBasis> | null; onActivity: () => void;
  current: CashRecord | null; count: CashCountPresentation; pending: number;
  onReview: () => void; onDetail: (id: string) => void; onOpen?: () => void; onReconcile?: (shift: CashRecord) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const active = current?.status === "open";
  const expected = active ? count.expected : basis?.expected;
  const diff = cashDifference(active ? count.variance : current?.variance);
  const action = !active && onOpen ? { label: "Open cash shift", run: onOpen }
    : current?.status === "closed" && onReconcile ? { label: "Reconcile latest shift", run: () => onReconcile(current) }
    : pending && onReconcile ? { label: "Review closed shifts", run: onReview } : null;
  const Icon = active ? LockKeyholeOpen : LockKeyhole;

  return <>
    {basis && (!basis.agrees || basis.expected !== expected) && <p className="cash-notice" role="alert">
      {expected == null ? "Expected cash unavailable." : "Linked payments differ from the recorded balance."} Refresh the ledger to verify.
    </p>}
    <div className="cash-split" id="shared-drawer-count">
      <section className="cash-slip" aria-label="Shift summary">
        <div className="cash-scene">
          <CashCove className="cash-cove" />
          <div className="cash-operator">
            <span><Icon size={15} aria-hidden />{active ? "Drawer open" : "Drawer closed"}</span>
            {current && <strong>{text(current.staff_name, "Shared drawer")}</strong>}
          </div>
          {current ? <h2>{active ? "Expected cash" : "Last counted"}<strong>{cashMoney(active ? expected : current.actual_cash)}</strong></h2>
            : <h2>No shifts recorded</h2>}
        </div>
        {current && basis && <div className="cash-slip-body">
          <dl id="cash-breakdown" data-expanded={expanded}>
            <div><dt>Opening cash</dt><dd>{cashMoney(current.opening_amount)}</dd></div>
            <div><dt>Cash received</dt><dd>{basis.incoming === null ? "—" : "+" + cashMoney(basis.incoming)}</dd></div>
            <div><dt>Cash paid out</dt><dd>{basis.outgoing === null ? "—" : "−" + cashMoney(basis.outgoing)}</dd></div>
            {!active && <div><dt>Expected cash</dt><dd>{cashMoney(expected)}</dd></div>}
          </dl>
          {diff.amount !== null && <div className="cash-result" data-balanced={diff.amount === 0}>
            <span>{active ? "Counted " + cashMoney(count.counted) : "Difference"}</span>
            <strong>{diff.amount ? diff.label + " " + cashMoney(diff.amount) : diff.label}</strong>
          </div>}
          <div className="cash-slip-actions">
            <button type="button" aria-expanded={expanded} aria-controls="cash-breakdown" onClick={() => setExpanded(!expanded)}>Breakdown <ChevronDown size={16} aria-hidden /></button>
            <button type="button" onClick={() => onDetail(String(current.id))}>Shift details <ArrowUpRight size={16} aria-hidden /></button>
          </div>
        </div>}
      </section>
      {active && count.mayClose ? <section className="cash-physical" aria-label="Physical count">{count.entry}</section>
        : <section className="cash-card cash-gate">
          <Icon size={24} aria-hidden />
          <h2>{active ? "Shared drawer" : current ? stateLabel(current) : "No open shift"}</h2>
          {active ? <>
            <p>{text(current.staff_name, "The opener")} owns this drawer. Only the opener, day-close Manager or Owner can close it.</p>
            <button type="button" className="cash-button" onClick={onActivity}>View activity <ArrowRight size={16} aria-hidden /></button>
          </> : <>
            {current && <p>{cashDate(current.closed_at)}</p>}
            <p>No drawer is open. Cash payments require an open drawer.</p>
            {action && <button type="button" className="cash-button cash-primary" disabled={count.busy} onClick={action.run}>{action.label}<ArrowRight size={16} aria-hidden /></button>}
          </>}
        </section>}
    </div>
  </>;
}

const views = [
  { id: "drawer", label: "Drawer", icon: Wallet },
  { id: "activity", label: "Activity", icon: ListFilter },
  { id: "history", label: "History", icon: History },
  { id: "shift", label: "Handover", icon: ArrowRightLeft },
] as const;
type View = typeof views[number]["id"];

export default function CashShiftsWorkspace({ initialShiftId, ledger, actorId, role, search, setSearch, onOpen, onRefresh, onOpenHandovers, onCreateHandover, onOpenReport, refreshError = "" }: Props) {
  const [view, setView] = useState<View>(initialShiftId ? "history" : "drawer");
  const [historyJump, setHistoryJump] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [detailId, setDetailId] = useState<string | null>(initialShiftId ?? null);
  const [movementId, setMovementId] = useState<string | null>(null);
  const [reconcileId, setReconcileId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [refresh, setRefresh] = useState(0);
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
  const movement = movementId ? ledger.cashShifts.find(row => row.id === movementId) : current;
  const pending = ledger.cashShifts.filter(row => row.status === "closed").length;
  const saved = (result?: string) => { if (result) setMessage(result); onRefresh(); };
  const openReconcile = (row: CashRecord) => { setDetailId(null); setReconcileId(String(row.id)); };
  const jump = (next: View) => {
    setView(next);
    requestAnimationFrame(() => {
      const tab = document.getElementById(`cash-${next}-tab`);
      tab?.focus({ preventScroll: true });
      tab?.scrollIntoView?.({ block: "nearest" });
    });
  };
  const showActivity = (id: string | null) => {
    setMovementId(id === current?.id ? null : id);
    jump("activity");
  };
  const review = () => {
    setSearch(""); setFilters({ ...emptyFilters, status: "closed" }); setHistoryJump(n => n + 1); jump("history");
  };
  const cash = view === "drawer";
  const panel = (id: View) => ({ id: `cash-${id}-panel`, role: "tabpanel", "aria-labelledby": `cash-${id}-tab`, hidden: view !== id });
  return <div className="cash-workspace si-workspace si-large">
    <header className="cash-header">
      <h1>Cash &amp; Shifts</h1>
      <button type="button" className="cash-refresh" aria-label="Refresh cash ledger" title="Refresh cash ledger" onClick={() => { setRefresh(n => n + 1); onRefresh(); }}>
        <RefreshCw size={17} aria-hidden />
      </button>
      <SlidingRail active={view} role="tablist" aria-label="Cash and shift operations">
        {views.map(({ id, label, icon: Icon }) => <button type="button" role="tab" key={id} id={`cash-${id}-tab`} aria-controls={`cash-${id}-panel`}
          aria-selected={view === id} tabIndex={view === id ? 0 : -1} onClick={() => setView(id)}>
          <Icon size={16} aria-hidden />{label}
        </button>)}
      </SlidingRail>
    </header>
    {message && <p className="cash-feedback" role="status"><CheckCircle2 size={18} aria-hidden />{message}</p>}
    {detailId && !detail && <p className="cash-notice" role="status">
      This shift is unavailable in your ledger. <button type="button" className="si-link" onClick={() => setDetailId(null)}>Dismiss</button>
    </p>}
    {refreshError && <p className="cash-notice" role="alert">Refresh failed. {refreshError} Values below are from the last successful ledger read.</p>}
    <div {...panel("drawer")}>
      <CashCountPanel ledger={ledger} actorId={actorId} role={role} onSaved={saved} onStale={onRefresh} renderWorkspace={count =>
        <DrawerSummary current={current} count={count} basis={basis} onActivity={() => showActivity(null)} pending={pending}
          onReview={review} onOpen={mayOpen ? onOpen : undefined} onDetail={setDetailId} onReconcile={mayReconcile ? openReconcile : undefined} />
      } />
    </div>
    <div className={cash && current ? "cash-lower" : undefined} {...(cash ? {} : panel("shift"))}>
      {cash && current && <CashActivity key={String(current.id)} shift={current} transactions={ledger.transactions} viewAll={() => showActivity(null)} />}
      <CashHandovers key={`${actorId}:${role}:${refresh}`} actorId={actorId} role={role} shifts={ledger.cashShifts} now={now} preview={cash} onOpen={onOpenHandovers}
        onCreateHandover={onCreateHandover} onOpenReport={onOpenReport} onViewShift={setDetailId} onViewHandovers={() => jump("shift")} onViewHistory={() => jump("history")} />
    </div>
    {cash && <div {...panel("shift")} />}
    <div {...panel("activity")}>
      {view === "activity" && (movement ? <CashActivity key={String(movement.id)} shift={movement} transactions={ledger.transactions}
        active={!!active} onDetail={() => setDetailId(String(movement.id))} onCurrent={movement !== current ? () => showActivity(null) : undefined} />
        : movementId ? <div className="cash-notice" role="alert">This shift is no longer in the ledger. <button className="cash-text-action" onClick={() => showActivity(null)}>View latest activity</button></div>
        : <p className="cash-empty">No shifts recorded yet.</p>)}
    </div>
    <div {...panel("history")}>
      {view === "history" && <CashHistory key={historyJump} ledger={ledger} search={search} setSearch={setSearch} filters={filters}
        setFilters={setFilters} onDetail={setDetailId} onActivity={showActivity} onReview={pending && mayReconcile ? review : undefined}
        onReconcile={mayReconcile ? openReconcile : undefined} />}
    </div>
    <Modal isOpen={Boolean(detail)} onClose={() => setDetailId(null)} title={detail ? `${text(detail.staff_name)}’s shift` : "Cash shift"} description={detail ? `${text(detail.location, "Shared drawer")} · ${stateLabel(detail)}` : undefined} className="cash-count-dialog" size="lg"
      aside={detail && <>
        <h3>Expected cash</h3>
        <p className="modal-aside-value">{cashMoney(detail.status === "open" ? cashExpected(detail.opening_amount, detail.collected) : detail.expected_cash)}</p>
        <ModalRows rows={[["Time", cashDuration(detail, now)], ["Shift ID", String(detail.id)]]} />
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
