"use client";

import { useCallback, useRef, useState } from "react";
import { CirclePause, History, Inbox, Layers, Loader2, RotateCcw, SkipForward } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import {
  canRetryAgain, canSkipPartner, PARTNER_LABELS, problemText, readableName,
  type DeliveryMode, type ParkedMessage, type ReviewAction,
} from "@/lib/integration-outbox-rules";

type Waiting = { id: string; eventType: string; sourceId: string }[];
type MessageProps = {
  message: ParkedMessage; view: DeliveryMode; canSkip: boolean;
  onClose: (unconfirmed: boolean) => void; onDone: (title: string) => void; onChanged: (message: string) => void;
};

const sections = [["queue", "Queue", Layers], ["history", "History", History], ["details", "Details", Inbox]] as const;
/** The message changed after this screen loaded. The list reloads before anyone decides again. */
const CHANGED = ["INTEGRATION_OUTBOX_STALE", "INTEGRATION_OUTBOX_NOT_PARKED", "INTEGRATION_OUTBOX_NOT_FOUND"];
const UNCONFIRMED = "We couldn't confirm this change. Try again with the same reason. It won't be done twice.";

const nameOf = (message: ParkedMessage) => `${PARTNER_LABELS[message.partner]}: ${readableName(message.eventType)}`;
const later = (count: number) => `${count} later message${count === 1 ? "" : "s"}`;

export function IntegrationMessage({ stale, ...props }: MessageProps & { stale: boolean }) {
  const { message, view, canSkip, onClose } = props;
  const [tab, select] = useState("queue");
  const [action, setAction] = useState<ReviewAction>();
  const [waiting, setWaiting] = useState<Waiting>();
  const retry = canRetryAgain(message.attempts);
  const skipBlocked = !canSkipPartner(message.partner) ? "Finance messages can't be skipped." : !canSkip ? "Only the Owner can skip a message." : "";

  // Read only the names of the next two blocked messages, once per opened review.
  useInitialLoad(useCallback(async (signal: AbortSignal) => {
    if (!message.heldBack || stale) return;
    const response = await fetchPublic(`/api/admin/integration-outbox/${message.id}`, { cache: "no-store", signal }).catch(() => null);
    const body = response?.ok ? await readResponse(response).catch(() => null) : null;
    if (!signal.aborted) setWaiting(Array.isArray(body?.data) ? body.data : []);
  }, [message, stale]));

  if (action && !stale) return <ReviewDialog {...props} action={action} waiting={waiting}
    onClose={unconfirmed => { if (unconfirmed) onClose(true); else setAction(undefined); }} />;

  return <Modal isOpen onClose={() => onClose(false)} title="Message review" className="ic-dialog"
    footer={<button type="button" className="btn btn-soft" onClick={() => onClose(false)}>Done</button>}>
    <div className="ic-stack">
      <div className="ic-line"><h3>{nameOf(message)}</h3>
        <span className="ic-state" data-status="dead"><CirclePause size={16} aria-hidden />Stopped</span></div>
      <div><p>{problemText(message.lastError)}</p>
        <p className="ic-muted">{view === "mock" ? "Test" : "Live"} · {formatHotelDateTime(message.parkedAt)} · {message.attempts} of {message.maxAttempts} tries</p>
      </div>
      {stale ? <ModalNote tone="bad">Refresh the list before making a decision.</ModalNote> :
        (retry || !skipBlocked) && <div className="ic-actions">
          {retry && <button type="button" className="btn btn-accent" onClick={() => setAction("retry")}><RotateCcw size={16} aria-hidden />Try again</button>}
          {!skipBlocked && <button type="button" className="btn btn-soft" onClick={() => setAction("skip")}><SkipForward size={16} aria-hidden />Skip message</button>}
        </div>}
      {!retry && <p>This message reached 100 tries and can&apos;t be tried again.</p>}
      {skipBlocked && <p className="ic-muted">{skipBlocked}</p>}
      <SlidingRail role="group" active={tab} aria-label="Message details" scrollControls>
        {sections.map(([key, title, Icon]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => select(key)}>
          <Icon size={16} aria-hidden />{title}</button>)}
      </SlidingRail>
      {tab === "queue" ? <Queue message={message} waiting={stale ? [] : waiting} /> :
        tab === "history" ? <AttemptHistory message={message} /> :
        <dl className="ic-refs">
          <div><dt>Source</dt><dd>{readableName(message.source.table)}</dd></div>
          <div><dt>Record</dt><dd>{message.source.id}</dd></div>
          <div><dt>Version</dt><dd>{message.source.version}</dd></div>
          <div><dt>Message ID</dt><dd>{message.eventId}</dd></div>
          <div><dt>Stopped</dt><dd>{formatHotelDateTime(message.parkedAt)}</dd></div>
        </dl>}
    </div>
  </Modal>;
}

function AttemptHistory({ message }: { message: ParkedMessage }) {
  const { history, attempts } = message;
  if (!history.length) return <p className="ic-muted">No attempt history available.</p>;
  return <div>
    <h3>{attempts > history.length ? history.length === 1 ? "Latest try" : `Latest ${history.length} tries` : "Every try"}</h3>
    <ol className="ic-history">{history.map(entry => <li key={entry.attempt}>
      <span><b>Try {entry.attempt}</b> · {formatHotelDateTime(entry.finishedAt)}</span>
      <p>{problemText(entry.errorCode)}</p>
    </li>)}</ol>
  </div>;
}

function Queue({ message, waiting, action }: { message: ParkedMessage; waiting?: Waiting; action?: ReviewAction }) {
  const skip = action === "skip";
  const held = message.heldBack, remaining = held - (waiting?.length ?? 0);
  return <div className="ic-queue">
    <h3>{action ? "After confirmation" : "Delivery order"}</h3>
    <ol className="modal-queue" aria-label="Messages in line">
      <li data-out={skip || undefined}><b>1</b><div>{nameOf(message)}<small>{message.source.id}</small></div>
        <span>{skip ? "Never sent" : action ? "Tries again" : "Stopped"}</span></li>
      {waiting?.map((next, i) => <li key={next.id}><b>{i + 2}</b><div>{readableName(next.eventType)}<small>{next.sourceId}</small></div>
        <span>{!skip ? "Waits" : i ? "Then this" : "Goes next"}</span></li>)}
    </ol>
    {!held ? <p>No other message waits for this one.</p> : remaining > 0 &&
      <p>{waiting?.length ? `${remaining} more` : later(held)} {remaining === 1 ? "waits" : "wait"} behind {waiting?.length ? "these" : "this one"}.</p>}
    {!!held && !waiting && <p role="status">Loading the next messages…</p>}
    {!!held && waiting?.length === 0 && <p className="ic-muted">The names of the waiting messages are unavailable.</p>}
  </div>;
}

function ReviewDialog({ message, action, view, waiting, canSkip, onClose, onDone, onChanged }:
  MessageProps & { action: ReviewAction; waiting?: Waiting }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = useRef(false);
  // The same reason repeats the same request, so an unconfirmed change is never made twice.
  const attempt = useRef({ reason: "", key: "" });
  // The change may have been saved: closing the window then loads the latest list.
  const unconfirmed = useRef(false);
  const close = () => { if (!busy.current) onClose(unconfirmed.current); };
  const skip = action === "skip";

  async function save() {
    if (busy.current || (skip ? !canSkip || !canSkipPartner(message.partner) : !canRetryAgain(message.attempts))) return;
    const text = reason.trim();
    if (text.length < 3) { setError("Enter a reason (at least 3 characters)."); input.current?.focus(); return; }
    if (attempt.current.reason !== text) attempt.current = { reason: text, key: crypto.randomUUID() };
    busy.current = true; setSaving(true); setError("");
    try {
      const response = await fetchPublic(`/api/admin/integration-outbox/${message.id}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason: text, expectedAttempts: message.attempts, idempotencyKey: attempt.current.key }),
      });
      const body = await readResponse(response);
      if (response.ok) { onDone(skip ? "Message skipped." : "Message is waiting to be sent again."); return; }
      const failure = userMessage(body.error, UNCONFIRMED);
      if (CHANGED.includes(String(body.code))) { onChanged(failure); return; }
      if (body.outcome === "unknown") unconfirmed.current = true;
      setError(body.outcome === "unknown" ? UNCONFIRMED : failure);
    } catch { unconfirmed.current = true; setError(UNCONFIRMED); }
    finally { busy.current = false; setSaving(false); }
  }

  const remaining = Math.min(3, 100 - message.attempts);
  return <Modal isOpen onClose={close} title={skip ? "Skip this message?" : "Try this message again?"} className="ic-dialog"
    description={skip ? "You can’t undo this. Haven keeps the record and won’t send the message again." :
      `This queues up to ${remaining} more ${remaining === 1 ? "attempt" : "attempts"}. Nothing is sent now.`}
    initialFocusRef={input} closeOnEscape={!saving} closeOnOverlayClick={!saving} showCloseButton={!saving}
    aside={<Queue message={message} waiting={waiting} action={action} />}
    footer={<>
      <button type="button" className="btn btn-soft" onClick={close} disabled={saving}>Cancel</button>
      <button type="button" className={`btn btn-accent${skip ? " danger-action" : ""}`} onClick={() => void save()} disabled={saving}>
        {saving && <Loader2 className="spin" size={16} aria-hidden />} {saving ? "Saving" : skip ? "Skip permanently" : "Queue for retry"}</button>
    </>}>
    <div className="ic-stack">
      <div><b>{nameOf(message)}</b><p className="ic-muted">{view === "mock" ? "Test" : "Live"} · {message.source.id}</p></div>
      <p>{problemText(message.lastError)}</p>
      {skip && message.heldBack > 0 && <p>{later(message.heldBack)} {message.heldBack === 1 ? "is" : "are"} waiting. Only the next one can proceed.</p>}
      {message.partner === "finance" && view === "live" && <p>Finance is not connected yet. This message will wait in the queue.</p>}
      <label className="modal-field">{skip ? "Why skip it?" : "Reason"} (required)
        <textarea ref={input} rows={3} maxLength={500} required value={reason} disabled={saving}
          placeholder={skip ? "Why can this message be skipped?" : "What changed since the last try?"}
          onChange={event => { setReason(event.target.value); setError(""); }} aria-invalid={Boolean(error)} aria-describedby={error ? "integration-status-error" : undefined} />
      </label>
      {error && <ModalNote id="integration-status-error" tone="bad" role="alert">{error}</ModalNote>}
    </div>
  </Modal>;
}
