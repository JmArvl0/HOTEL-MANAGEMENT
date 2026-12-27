"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Calculator, Check, CircleAlert, CircleCheck, Plus, RefreshCw, Save } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { billTotal, CashBillCounter, type BillCount } from "./cash-bill-counter";
import { cashMoney, cashNumber, cashExpected, cashDifference, cashCountVariance, canCloseDrawer, cashDate } from "@/lib/cash-shift-display";
import type { CashDrawerLedger } from "@/lib/accounting";
import type { Role } from "@/lib/types";
import "./cash-count-panel.css";

const maxCash = 10_000_000;
const amountError = "Enter a fresh physical cash count from ₱0 to ₱10,000,000 with up to two decimal places.";
const noteError = "Explain the cash difference in at least 3 characters.";

function readCount(value: string) {
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(value)) return null;
  const amount = cashNumber(value);
  return amount !== null && amount <= maxCash ? amount : null;
}

export type CashCountPresentation = {
  counted: number | null; variance: number | null; expected: number | null;
  busy: boolean; mayClose: boolean; entry: ReactNode;
};
type SavedCount = {
  actualCash: number; notes: string; basis: string; version: number; closeKey: string;
  updatedAt: string; invalidatedAt?: string | null; stale?: boolean;
};
type CountContext = { status: string; basis: string; expectedCash: number; draft: SavedCount | null };
type CashCountProps = {
  ledger: CashDrawerLedger; actorId: string; role: Role;
  onSaved: (message?: string) => void; onStale?: () => void;
  renderWorkspace?: (count: CashCountPresentation) => ReactNode;
};
export default function CashCountPanel(props: CashCountProps) {
  const shiftId = props.ledger.cashShifts.find(s => s.status === "open")?.id ?? "closed";
  return <DrawerCount key={String(shiftId) + ":" + props.actorId + ":" + props.role} {...props} />;
}
function DrawerCount({ ledger, actorId, role, onSaved, onStale, renderWorkspace }: CashCountProps) {
  const formId = useId();
  const shift = ledger.cashShifts.find(s => s.status === "open");
  const mayClose = Boolean(shift && canCloseDrawer(shift, actorId, role));
  const shiftId = String(shift?.id ?? "");
  const [count, setCount] = useState("");
  const [pieces, setPieces] = useState<BillCount>({});
  const [calculatorBasis, setCalculatorBasis] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [context, setContext] = useState<CountContext | null>(null);
  const [countBasis, setCountBasis] = useState("");
  const [version, setVersion] = useState(0);
  const [chosen, setChosen] = useState(false);
  const [loading, setLoading] = useState(mayClose);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [closed, setClosed] = useState(false);
  const pending = useRef<SavedCount | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const recoveryRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saved = context?.draft && !context.draft.invalidatedAt ? context.draft : null;
  const counted = readCount(count);
  const expected = context ? cashNumber(context.expectedCash) : cashExpected(shift?.opening_amount, shift?.collected);
  const variance = cashCountVariance(counted, expected);
  const stale = Boolean(count && context && countBasis !== context.basis);
  const dirty = Boolean(count || note) && !(saved && counted === Number(saved.actualCash) && note.trim() === saved.notes && countBasis === saved.basis);
  const chooseSaved = Boolean(saved && !chosen);
  const activity = useMemo(() => JSON.stringify((ledger.transactions ?? []).filter(row => row.cash_shift_id === shiftId && row.status === "paid")
    .map(row => [row.id, row.amount, row.purpose, row.method]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))), [ledger.transactions, shiftId]);

  // The dashboard supplies an inline refresh function. Typing in history must not refetch a count.
  const refresh = useRef(onStale);
  useEffect(() => { refresh.current = onStale; }, [onStale]);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!mayClose) return;
    setLoading(true);
    try {
      const response = await fetchPublic("/api/accounting/cash-shifts/" + shiftId, { cache: "no-store", signal });
      const body = await readResponse(response);
      if (!response.ok || typeof body.data?.basis !== "string" || typeof body.data?.status !== "string") throw new Error(body.error || "Saved count unavailable. Reload before saving or closing.");
      if (signal?.aborted) return;
      setContext(body.data);
      if (body.data.status !== "open") { setMessage("This drawer is already closed. Refresh to view its recorded count."); refresh.current?.(); }
    } catch (cause) {
      if (!signal?.aborted) { setContext(null); setError(userMessage(cause, "Unable to load the saved count.")); }
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [mayClose, shiftId, setError]);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); });
    return () => controller.abort();
  }, [load, activity]);
  useEffect(() => {
    if (!dirty && !uncertain) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, uncertain]);

  function enterCount(value: string, bills: BillCount) {
    if (!count && context) setCountBasis(context.basis);
    setCount(value); setPieces(bills); setError("");
  }
  function resume() {
    if (!saved || uncertain) return;
    setCount(String(saved.actualCash)); setPieces({}); setNote(saved.notes); setCountBasis(saved.basis);
    setVersion(saved.version); setChosen(true); setError(""); setNoteOpen(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }
  function fresh() {
    if (!context || uncertain) return;
    setNoteOpen(false);
    setCount(""); setPieces({}); setNote(""); setCountBasis(context.basis); setVersion(context.draft?.version ?? 0);
    setChosen(true); setError(""); requestAnimationFrame(() => inputRef.current?.focus());
  }
  async function saveDraft(): Promise<SavedCount> {
    if (counted === null) throw new Error(amountError);
    if (!context || context.status !== "open") throw new Error("Reload the drawer before saving or closing.");
    if (stale) throw new Error("Cash activity changed. Start a fresh physical count before saving or closing.");
    if (!dirty && saved) return saved;
    const response = await fetchPublic("/api/accounting/cash-shifts/" + shiftId, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actualCash: counted, notes: note.trim(), basis: countBasis, version })
    });
    const body = await readResponse(response);
    if (!response.ok) {
      if (response.status === 409) void load();
      if (body.outcome === "unknown") throw new Error("We couldn't confirm the save. Reload the drawer to check your saved count.");
      throw new Error(body.error || "Unable to save. Your entries are preserved.");
    }
    if (!body.data?.closeKey || !body.data?.version) throw new Error("Save result unavailable. Reload the saved draft before continuing.");
    const draft = body.data as SavedCount;
    setContext(current => current && { ...current, draft }); setVersion(draft.version); setChosen(true);
    return draft;
  }
  async function saveAndReturn() {
    if (busy || uncertain || reviewOpen || counted === null) return;
    setBusy(true); setError("");
    try { await saveDraft(); setReviewOpen(false); }
    catch (cause) { setError(userMessage(cause, "Unable to save. Your entries are preserved.")); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent, fromReview = false) {
    event.preventDefault();
    if (!shift || !mayClose || busy || closed) return;
    if (!uncertain && counted === null) { setError(amountError); inputRef.current?.focus(); return; }
    if (!uncertain && (loading || !context || stale || chooseSaved || expected === null)) return;
    if (!uncertain && variance !== 0 && note.trim().length < 3) {
      setError(noteError); noteRef.current?.focus(); return;
    }
    if (renderWorkspace && !fromReview) {
      setError(""); setReviewOpen(true);
      return;
    }
    setBusy(true); setError("");
    try {
      const draft = pending.current ?? await saveDraft();
      pending.current = draft; setUncertain(true);
      const response = await fetchPublic("/api/accounting/cash-shifts/" + shiftId, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "close", draftVersion: draft.version, idempotencyKey: draft.closeKey })
      });
      const body = await readResponse(response);
      if (!response.ok) {
        if (response.status === 409 || response.status === 403) { pending.current = null; setUncertain(false); void load(); onStale?.(); }
        if (body.outcome === "unknown") throw new Error("Close result unavailable. Retry the same saved count.");
        throw new Error(body.error || "Close result unavailable. Retry the same saved count.");
      }
      const result = "Drawer closed. Expected " + cashMoney(body.data.expectedCash) + "; counted " + cashMoney(body.data.actualCash) + "; variance " + cashMoney(body.data.variance) + ".";
      pending.current = null; setUncertain(false); setClosed(true); setMessage(result);
      setReviewOpen(false); setCount(""); setPieces({}); setNote(""); setContext(null); onSaved(result);
    } catch (cause) { setError(userMessage(cause, "Close result unavailable. Retry the same saved count.")); }
    finally { setBusy(false); }
  }
  const recount = stale || Boolean(chooseSaved && (saved?.stale || saved?.basis !== context?.basis));
  const awaitingRefresh = closed || Boolean(context && context.status !== "open");
  const unavailable = !context && !loading && mayClose && !closed;
  const disabled = busy || loading || !context || awaitingRefresh || recount || chooseSaved;
  const valid = counted !== null;
  const invalid = !valid && (error === amountError || (!!count && !/^\d*\.$/.test(count)));
  const needsNote = variance !== null && variance !== 0;
  const noteVisible = needsNote || noteOpen || !!note;
  const savedSame = saved && valid && !dirty;
  const visibleCount = chooseSaved ? cashNumber(saved?.actualCash) : counted;
  const visibleVariance = recount || unavailable || loading || awaitingRefresh ? null : cashCountVariance(visibleCount, expected);
  const diff = cashDifference(visibleVariance);
  const blocked = awaitingRefresh || uncertain || unavailable || recount || chooseSaved;
  const closeReview = () => {
    if (busy) return;
    setReviewOpen(false);
    if (!uncertain) setError("");
  };
  const reviewLabel = uncertain ? "Retry closing drawer" : "Close shared drawer";
  const reviewAmounts = <dl className="cash-till-summary">
    <div><dt>Expected cash</dt><dd>{cashMoney(expected)}</dd></div>
    <div><dt>Counted cash</dt><dd>{cashMoney(counted)}</dd></div>
    <div data-tone={diff.tone}>
      <dt>{diff.tone === "balanced" ? <CircleCheck aria-hidden size={17} /> : <CircleAlert aria-hidden size={17} />}{diff.label}</dt>
      {diff.tone === "variance" && <dd>{cashMoney(diff.amount)}</dd>}
    </div>
  </dl>;
  const countState = <div className="cash-count-entry cash-till-state">
    {awaitingRefresh ? <p role="status">Drawer closed. Refresh the ledger to see the recorded shift.</p>
      : uncertain ? <>
        <CircleAlert size={24} aria-hidden />
        <h2>Close unconfirmed</h2>
        {!error && <p>Retry with the same saved count.</p>}
        {renderWorkspace ? <button ref={recoveryRef} type="button" className="cash-till-primary" disabled={busy} onClick={() => setReviewOpen(true)}>Review unconfirmed close</button>
          : <form onSubmit={submit}><button type="submit" className="cash-till-primary" disabled={busy}>{reviewLabel}</button></form>}
      </> : unavailable ? <>
        <CircleAlert size={24} aria-hidden />
        <h2>Saved count unavailable</h2>
        <button ref={recoveryRef} type="button" className="cash-till-primary" onClick={() => { setError(""); void load(); }}>Reload saved count</button>
      </> : <>
        {recount ? <RefreshCw size={24} aria-hidden /> : <Save size={24} aria-hidden />}
        <h2>{recount ? "Cash activity changed" : "Saved count"}</h2>
        <p role={recount ? "alert" : "status"}>{recount ? "Count the drawer again before closing." : "Draft saved at " + cashDate(saved?.updatedAt)}</p>
        <div className="cash-till-actions">
          <button ref={recoveryRef} type="button" className={recount ? "cash-till-primary" : "cash-till-secondary"} disabled={busy || loading} onClick={fresh}>Start a fresh count</button>
          {saved && (!recount || !renderWorkspace) && <button type="button" className="cash-till-primary" disabled={busy || loading} onClick={resume}>Resume saved draft</button>}
        </div>
      </>}
    {error && !reviewOpen && <p className="cash-till-error" role="alert">{error}</p>}
  </div>;
  const entry = <>
    {blocked && countState}
    {!uncertain && !awaitingRefresh && <form className="cash-count-entry" aria-busy={busy || loading} hidden={blocked && !!renderWorkspace} onSubmit={submit} noValidate>
      <div className="cash-till-title">
        <h2><label htmlFor={formId + "-amount"}>Physical count</label></h2>
        <button type="button" className="cash-till-calculate" aria-haspopup="dialog" disabled={disabled}
          onClick={() => context && setCalculatorBasis(context.basis)}>
          <Calculator size={17} aria-hidden />{billTotal(pieces) ? "Edit bills" : "Count by bill"}
        </button>
      </div>
      <div>
        <div className="cash-till-input" data-invalid={invalid}>
          <span aria-hidden>₱</span>
          <input ref={inputRef} id={formId + "-amount"} aria-label="Physical cash counted (PHP)" type="text"
            inputMode="decimal" autoComplete="off" required placeholder="0.00" aria-invalid={invalid}
            aria-describedby={formId + "-help"} value={count} disabled={disabled} onChange={event => {
              const raw = event.target.value.trim();
              enterCount(/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw) ? raw.replaceAll(",", "") : raw, {});
            }} />
        </div>
        <div className="cash-till-meta">
          {invalid ? <p id={formId + "-help"} className="cash-till-error" role="alert">{count ? amountError : "Enter the fresh physical cash count."}</p>
            : <p id={formId + "-help"} role="status">{loading ? "Checking draft…" : savedSame ? <><Check size={16} aria-hidden />Draft saved at {cashDate(saved.updatedAt)}</>
              : dirty ? "Unsaved changes" : "Include the opening float"}</p>}
          {chosen && saved && !savedSame && !saved.stale && saved.basis === context?.basis &&
            <button type="button" disabled={disabled} onClick={resume}>Restore draft</button>}
        </div>
      </div>
      {!noteVisible && <button type="button" className="cash-till-add" aria-expanded="false" aria-controls={formId + "-note"} disabled={disabled}
        onClick={() => { setNoteOpen(true); requestAnimationFrame(() => noteRef.current?.focus()); }}>
        <Plus size={16} aria-hidden />Add closing note
      </button>}
      <div className="cash-till-note" hidden={!noteVisible}>
        <label htmlFor={formId + "-note"}>{needsNote ? "Why is the count different?" : "Closing note"}</label>
        <textarea ref={noteRef} id={formId + "-note"} rows={2} maxLength={400} value={note} disabled={disabled}
          aria-label="Count note / variance explanation" aria-invalid={error === noteError} required={needsNote}
          aria-describedby={error === noteError ? formId + "-error" : undefined}
          onChange={event => { setNote(event.target.value); setError(""); }} />
      </div>
      {error && !blocked && !reviewOpen && error !== amountError && <p id={formId + "-error"} className="cash-till-error" role="alert">{error}</p>}
      {!renderWorkspace && !blocked && reviewAmounts}
      <div className="cash-till-actions">
        <button type="button" className="cash-till-secondary" disabled={disabled || !valid || !!savedSame} onClick={() => void saveAndReturn()}>
          {busy && !reviewOpen ? "Saving…" : renderWorkspace ? "Save draft" : "Save draft & return"}
        </button>
        <button type="submit" className="cash-till-primary" disabled={disabled || expected === null}>
          {renderWorkspace ? <>Review count<ArrowRight size={17} aria-hidden /></> : reviewLabel}
        </button>
      </div>
    </form>}
    {calculatorBasis !== null && !awaitingRefresh && <BillCalculator original={pieces} typed={count}
      disabled={disabled || calculatorBasis !== context?.basis} loading={loading}
      onCancel={() => setCalculatorBasis(null)} onApply={next => {
        enterCount(billTotal(next), next);
        setCalculatorBasis(null);
        requestAnimationFrame(() => inputRef.current?.focus());
      }} />}
  </>;
  if (!renderWorkspace) {
    return <section id="shared-drawer-count" className="cash-physical">
      {message && <p role="status">{message}</p>}
      {!shift ? <p>No drawer is open.</p>
        : !mayClose ? <p>The opener, the day-close Manager or the Owner can close this shared drawer. Expected cash: {cashMoney(expected)}.</p> : entry}
    </section>;
  }
  return <>
    {renderWorkspace({
      counted: visibleCount, variance: visibleVariance, expected, busy: busy || awaitingRefresh, mayClose,
      entry: mayClose ? entry : null,
    })}
    <Modal isOpen={reviewOpen && mayClose && !awaitingRefresh} onClose={closeReview} title="Confirm drawer close"
      initialFocusRef={editRef} returnFocusRef={blocked ? recoveryRef : inputRef} className="cash-count-dialog cash-till-dialog"
      confirmDiscard={false} closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy}
      footer={<div className="cash-till-actions">
        <button ref={editRef} type="button" className="cash-till-secondary" disabled={busy} onClick={closeReview}>
          {uncertain ? "Back" : "Edit count"}
        </button>
        <button type="submit" form={formId} className="cash-till-primary" disabled={busy || (!uncertain && (disabled || expected === null))}>
          {busy ? "Closing…" : reviewLabel}
        </button>
      </div>}>
      <form id={formId} className="cash-till-review" onSubmit={event => void submit(event, true)}>
        <div className="cash-till-identity">
          <span>{String(shift?.staff_name ?? "Shared drawer")}</span>
          <span>{shift?.opened_at ? cashDate(shift.opened_at) : "Drawer #" + shiftId.slice(0, 8)}</span>
        </div>
        {reviewAmounts}
        {note.trim() && <div className="cash-till-reason"><strong>Closing note</strong><p>{note.trim()}</p></div>}
        {error ? <p className="cash-till-error" role="alert">{error}</p>
          : <p role="status">{busy ? "Recording count…" : uncertain ? "This retries the same saved count."
            : recount ? "Cash activity changed. Count the drawer again." : loading ? "Checking current balance…"
            : "Closing ends cash collection for this shift."}</p>}
      </form>
    </Modal>
  </>;
}

type CalculatorProps = {
  original: BillCount; typed: string; disabled: boolean; loading: boolean;
  onCancel: () => void; onApply: (pieces: BillCount) => void;
};

// Stage denominations locally. Cancel never mutates a typed total or an existing bill count.
function BillCalculator({ original, typed, disabled, loading, onCancel, onApply }: CalculatorProps) {
  const formId = useId();
  const [pieces, setPieces] = useState(original);
  const [replace, setReplace] = useState(false);
  const total = Number(billTotal(pieces));
  const valid = total > 0 && total <= maxCash;
  function apply(event: FormEvent) {
    event.preventDefault();
    if (!valid || disabled) return;
    if (typed && !billTotal(original) && !replace) { setReplace(true); return; }
    onApply(pieces);
  }
  return <Modal isOpen title="Count by bill" onClose={onCancel} className="cash-count-dialog cash-till-dialog" confirmDiscard={false}
    footer={<div className="cash-till-actions">
      {!replace && <strong aria-live="polite">{cashMoney(total)}</strong>}
      <button type="button" className="cash-till-secondary" onClick={replace ? () => setReplace(false) : onCancel}>{replace ? "Back" : "Cancel"}</button>
      <button type="submit" form={formId} className="cash-till-primary" disabled={disabled || !valid}>{replace ? "Replace total" : "Use total"}</button>
    </div>}>
    <form id={formId} className="cash-till-review" onSubmit={apply}>
      {replace ? <>
        <strong>Replace the typed total?</strong>
        <dl className="cash-till-summary">
          <div><dt>Typed total</dt><dd>{cashMoney(readCount(typed))}</dd></div>
          <div><dt>Bill count</dt><dd>{cashMoney(total)}</dd></div>
        </dl>
      </> : <>
        <CashBillCounter pieces={pieces} disabled={disabled} onChange={setPieces} />
        {total > maxCash ? <p className="cash-till-error" role="alert">Total exceeds ₱10,000,000.</p> : <p>Only the total is saved.</p>}
      </>}
      {disabled && <p role="alert">{loading ? "Checking current balance…" : "Return to the drawer to check the latest activity."}</p>}
    </form>
  </Modal>;
}
