"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { billTotal, CashBillCounter, type BillCount } from "./cash-bill-counter";
import { cashMoney, cashNumber, cashExpected, cashDifference, cashCountVariance, canCloseDrawer, cashDate } from "@/lib/cash-shift-display";
import type { CashDrawerLedger } from "@/lib/accounting";
import type { Role } from "@/lib/types";

export type CashCountPresentation = {
  counted: number | null; variance: number | null; expected: number | null;
  busy: boolean; mayClose: boolean; review: () => void;
  action: string; countHint: string; countUnavailable: boolean;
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
  const [note, setNote] = useState("");
  const [context, setContext] = useState<CountContext | null>(null);
  const [countBasis, setCountBasis] = useState("");
  const [version, setVersion] = useState(0);
  const [chosen, setChosen] = useState(false);
  const [loading, setLoading] = useState(mayClose);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [closed, setClosed] = useState(false);
  const pending = useRef<SavedCount | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saved = context?.draft && !context.draft.invalidatedAt ? context.draft : null;
  const counted = cashNumber(count);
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
    setVersion(saved.version); setChosen(true); setError("");
  }
  function fresh() {
    if (!context || uncertain) return;
    setCount(""); setPieces({}); setNote(""); setCountBasis(context.basis); setVersion(context.draft?.version ?? 0);
    setChosen(true); setError(""); requestAnimationFrame(() => inputRef.current?.focus());
  }
  async function saveDraft(): Promise<SavedCount> {
    if (counted === null || counted < 0 || counted > 10000000) throw new Error("Enter a fresh physical cash count between ₱0.00 and ₱10,000,000.00.");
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
    if (busy) return;
    setBusy(true); setError("");
    try { await saveDraft(); setReviewOpen(false); }
    catch (cause) { setError(userMessage(cause, "Unable to save. Your entries are preserved.")); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!shift || !mayClose || busy || closed) return;
    if (!uncertain && (counted === null || counted < 0 || counted > 10000000)) { setError("Enter a fresh physical cash count between ₱0.00 and ₱10,000,000.00."); return; }
    if (!uncertain && (loading || !context || stale || chooseSaved || expected === null)) return;
    if (!uncertain && variance !== 0 && note.trim().length < 3) { setError("Explain the cash difference before closing the drawer."); return; }
    if (renderWorkspace && !confirming && !uncertain) {
      setError(""); setConfirming(true);
      requestAnimationFrame(() => editRef.current?.focus());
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
        if (response.status === 409 || response.status === 403) { pending.current = null; setUncertain(false); setConfirming(false); void load(); onStale?.(); }
        if (body.outcome === "unknown") throw new Error("Close result unavailable. Retry the same saved count.");
        throw new Error(body.error || "Close result unavailable. Retry the same saved count.");
      }
      const result = "Drawer closed. Expected " + cashMoney(body.data.expectedCash) + "; counted " + cashMoney(body.data.actualCash) + "; variance " + cashMoney(body.data.variance) + ".";
      pending.current = null; setUncertain(false); setClosed(true); setMessage(result);
      setReviewOpen(false); setConfirming(false); setCount(""); setPieces({}); setNote(""); setContext(null); onSaved(result);
    } catch (cause) { setError(userMessage(cause, "Close result unavailable. Retry the same saved count.")); }
    finally { setBusy(false); }
  }
  const review = confirming || uncertain;
  const staleDraft = chooseSaved && (saved?.stale || saved?.basis !== context?.basis);
  const recount = stale || staleDraft;
  const awaitingRefresh = closed || Boolean(context && context.status !== "open");
  const unavailable = !context && !loading && mayClose && !closed;
  const draftStatus = uncertain ? "Close unconfirmed. Retry with the same saved count."
    : loading ? "Loading saved count…"
    : unavailable ? "Saved count unavailable. Reload to continue."
    : recount ? "Cash activity changed. Start a fresh count and count the drawer again."
    : dirty ? "Unsaved changes. Save a draft before leaving."
    : chosen && saved && !count && !note ? "Fresh count not saved. The previous saved draft remains available."
    : saved ? "Draft saved at " + cashDate(saved.updatedAt) : "Count physical cash independently.";
  const action = awaitingRefresh ? "Drawer closed" : uncertain ? "Review unconfirmed close" : unavailable ? "Check saved count" : recount ? "Recount cash"
    : chooseSaved || dirty || counted !== null ? "Resume count" : "Start count";
  const countHint = awaitingRefresh ? "Refresh ledger" : uncertain ? "Close unconfirmed" : loading ? "Checking draft…" : unavailable ? "Draft unavailable"
    : recount ? "Recount required" : dirty ? "Unsaved changes" : saved && (chooseSaved || counted !== null) ? "Draft saved" : "Physical count";
  const diff = cashDifference(variance);
  const disabled = busy || loading || !context || context.status !== "open" || stale || chooseSaved;
  const controls = <>
    {!review && <button type="button" className="btn btn-secondary" disabled={disabled} onClick={() => void saveAndReturn()}>Save draft &amp; return</button>}
    {confirming && !uncertain && <button ref={editRef} type="button" className="btn btn-secondary" disabled={busy} onClick={() => {
      setConfirming(false); setError(""); requestAnimationFrame(() => inputRef.current?.focus());
    }}>Edit count</button>}
    <button key={review ? "confirm" : "review"} type="submit" form={formId} className="btn btn-primary" disabled={busy || (!uncertain && (disabled || expected === null))}>
      {busy ? "Recording count…" : uncertain ? "Retry closing drawer" : renderWorkspace && !confirming ? "Review & close" : "Close shared drawer"}
    </button>
  </>;
  const summary = <>
    <p>{review ? "You counted" : "Counted"}</p>
    <p className="modal-aside-value">{cashMoney(counted)}</p>
    <p aria-live="polite" data-tone={variance === null ? undefined : variance === 0 ? "ok" : "warn"}>
      {variance === null ? "The difference shows as you count." : <strong>{diff.label}{variance !== 0 && ` ${cashMoney(diff.amount)}`}</strong>}
    </p>
    <ModalRows rows={[["Opening float", cashMoney(shift?.opening_amount)], ["Net collected", cashMoney(shift?.collected)], ["Expected cash", cashMoney(expected)]]} />
  </>;
  const form = <form id={formId} className="modal-stack" onSubmit={submit}>
    {(!review || (uncertain && !busy) || recount || unavailable) && <div className="cash-count-state">
      <p role={recount || uncertain ? "alert" : "status"}>{draftStatus}</p>
      {!review && saved && (!staleDraft || !renderWorkspace) && <button type="button" className="cash-text-action" disabled={busy || loading} onClick={resume}>{chosen ? "Reload saved draft" : "Resume saved draft"}</button>}
      {!review && (saved || stale) && <button type="button" className="cash-text-action" disabled={busy || loading || !context} onClick={fresh}>Start a fresh count</button>}
      {unavailable && !uncertain && <button type="button" className="cash-button" onClick={() => { setError(""); void load(); }}>Reload saved count</button>}
    </div>}
    {review ? <>
      {note.trim() && <ModalNote title="Your note"><span className="cash-note-text">{note.trim()}</span></ModalNote>}
      <ModalNote role="status" title="Closing ends cash collection">Drawer #{shiftId.slice(0, 8)} keeps this count. A Manager can then reconcile the shift.</ModalNote>
    </> : <>
      <CashBillCounter pieces={pieces} disabled={disabled} onChange={next => enterCount(billTotal(next), next)} />
      <label className="modal-field">Physical cash counted (PHP)<input ref={inputRef} id="physical-cash-count" type="number" inputMode="decimal" required min="0" max="10000000" step="0.01" placeholder="Or type the total"
        value={count} disabled={disabled} onChange={event => enterCount(event.target.value, {})} /></label>
      <label className="modal-field">Count note / variance explanation<textarea rows={2} maxLength={400} value={note} disabled={disabled}
        onChange={event => { setNote(event.target.value); setError(""); }} required={counted !== null && variance !== 0} aria-describedby="cash-count-help" /></label>
      <p id="cash-count-help" className="cash-count-help">{variance === null || variance === 0 ? "A note is optional for a balanced drawer." : "Explain the difference in at least 3 characters before closing."}</p>
    </>}
    {error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
    {!renderWorkspace && <>{summary}<div className="btn-row">{controls}</div></>}
  </form>;
  if (renderWorkspace) {
    const visibleCount = chooseSaved ? cashNumber(saved?.actualCash) : counted;
    const close = () => { if (!busy) { setReviewOpen(false); setConfirming(false); } };
    return <>
      {renderWorkspace({
        counted: visibleCount, variance: recount || unavailable || loading || awaitingRefresh ? null : cashCountVariance(visibleCount, expected),
        expected, busy: busy || awaitingRefresh, mayClose, action, countHint, countUnavailable: loading || unavailable || awaitingRefresh,
        review: () => { if (chooseSaved && !staleDraft) resume(); setReviewOpen(true); },
      })}
      {message && !closed && context?.status && context.status !== "open" && <p className="cash-notice" role="alert">{message}</p>}
      <Modal isOpen={reviewOpen && mayClose && !awaitingRefresh} onClose={close} title={review ? "Confirm drawer close" : "Count the drawer"}
        description={`Drawer #${shiftId.slice(0, 8)} · ${String(shift?.staff_name ?? "Shared drawer")}`} initialFocusRef={inputRef} className="cash-count-dialog" confirmDiscard={false} aside={summary} closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy}
        footer={<div className="cash-count-actions">{controls}</div>}>
        {form}
      </Modal>
    </>;
  }
  return <section id="shared-drawer-count" className="panel hms-panel"><h3>Count &amp; close shared drawer</h3>
    {message && <p role="status">{message}</p>}
    {!shift ? <p>No drawer is open. Use Open shift to start the next drawer with a counted opening float.</p>
      : !mayClose ? <p>The opener, the day-close Manager or the Owner can close this shared drawer. Expected cash: {cashMoney(expected)}.</p> : form}
  </section>;
}
