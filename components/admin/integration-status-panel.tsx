"use client";

import { SlidingRail } from "@/components/ui/sliding-rail";
import { useCallback, useRef, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, SendHorizontal } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { HavenEmptyState, HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import {
  canRetryAgain, canSkipPartner, countStatus, OUTBOX_STATUSES, PARTNER_LABELS, problemText, readableName, STATUS_LABELS,
  type OutboxOverview, type ParkedMessage, type ReviewAction,
} from "@/lib/integration-outbox-rules";
import "@/components/catalog/approval-panel.css";
import "./integration-status-panel.css";

type Loaded = { canSkip: boolean; live: OutboxOverview; mock: OutboxOverview };
const VIEWS = [["live", "Real messages"], ["mock", "Test messages"]] as const;
const NOTES = {
  live: "Finance is not connected yet, so its messages wait here. Nothing on this page is sent to a partner.",
  mock: "These are test messages. They never reach a partner and are not counted with the real ones.",
};
/** The message changed after this screen loaded. The list reloads before anyone decides again. */
const CHANGED = ["INTEGRATION_OUTBOX_STALE", "INTEGRATION_OUTBOX_NOT_PARKED", "INTEGRATION_OUTBOX_NOT_FOUND"];
const LOAD_FAILED = "The integration status could not be loaded. Try again shortly.";
const UNCONFIRMED = "We couldn't confirm this change. Try again with the same reason. It won't be done twice.";

const nameOf = (message: ParkedMessage) => `${PARTNER_LABELS[message.partner]}: ${readableName(message.eventType)}`;
const later = (count: number) => `${count} later message${count === 1 ? "" : "s"}`;

/** Admin and Owner see what waits for each partner and decide what happens to a message that stopped. */
export default function IntegrationStatusPanel() {
  const toasts = useToasts();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState("");
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<"live" | "mock">("live");
  const [review, setReview] = useState<{ message: ParkedMessage; action: ReviewAction } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/admin/integration-outbox", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok) { setError(userMessage(body.error, LOAD_FAILED)); return; }
      setLoaded(body.data as Loaded);
      setError("");
    } catch { if (!signal?.aborted) setError(LOAD_FAILED); }
  }, []);
  useInitialLoad(load);
  const refresh = async () => { setLoading(true); await load(); setLoading(false); };

  const overview = loaded?.[view];
  const parkedTotal = overview ? countStatus(overview, "dead") : 0;
  const page = useTablePagination(overview?.parked ?? []);

  return <div className="workspace-body-inner approval-workspace integration-status">
    <PageHeader variant="band" eyebrow="System settings" title="Integration status"
      subtitle="Messages waiting for Finance and other partner systems, and the ones that need your decision."
      actions={<button type="button" className="btn btn-soft" onClick={() => void refresh()} disabled={loading || !loaded}>
        <RefreshCw size={15} aria-hidden="true" className={loading ? "spin" : ""} /><span>Refresh</span></button>} />
    {error && loaded && <HavenErrorAlert title="This list may be out of date" body={error} />}
    {changed && <HavenErrorAlert title="This message needs another look" body={changed} dismissible onDismiss={() => setChanged("")} />}
    {!loaded && error ? <HavenErrorAlert title="Integration status unavailable" body={error}
      action={<button type="button" className="btn btn-soft" onClick={() => void refresh()} disabled={loading}>Try again</button>} />
    : !loaded || !overview ? <div className="empty" role="status"><Loader2 className="spin" aria-hidden="true" /><h3>Loading integration status…</h3></div>
    : <>
      <SlidingRail active={view} className="integration-filters" role="group" aria-label="Message type">
        {VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => { setView(id); page.setPage(1); }}>{label}</button>)}
      </SlidingRail>
      <p className="integration-status-note">{NOTES[view]}</p>

      <section className="data-panel" aria-labelledby="integration-status-review">
        <div className="panel-heading"><div><h3 id="integration-status-review">Needs review</h3>
          <p>{parkedTotal > overview.parked.length ? `Showing the oldest ${overview.parked.length} of ${parkedTotal}.` : "Delivery stopped for these messages. Oldest first."}</p></div>
          <StatusBadge status={parkedTotal ? "pending" : "healthy"} label={String(parkedTotal)} /></div>
        {!overview.parked.length
          ? <HavenEmptyState icon={<CheckCircle2 />} title="Nothing needs review" body="A message appears here when it can't be delivered." />
          : <><ul className="approval-list">{page.rows.map(message => <ParkedRow key={message.id} message={message} canSkip={loaded.canSkip}
              onReview={action => { setChanged(""); setReview({ message, action }); }} />)}</ul>
            <TablePagination {...page} onPageChange={page.setPage} noun="messages" /></>}
      </section>

      <section className="data-panel" aria-labelledby="integration-status-partners">
        <div className="panel-heading"><div><h3 id="integration-status-partners">All messages by partner</h3></div></div>
        {!overview.partners.length
          ? <HavenEmptyState icon={<SendHorizontal />} title={view === "live" ? "No messages yet" : "No test messages"} body="Messages appear here when Haven prepares one." />
          : <ul className="approval-list">{overview.partners.map(({ partner, counts, last }) => <li key={partner} className="integration-status-partner">
              <div className="approval-row-main">
                <h4>{PARTNER_LABELS[partner]} {view === "live" && partner === "finance" && <StatusBadge status="not_configured" label="Not connected" size="sm" />}</h4>
                <p>Last message: {readableName(last.eventType)}, {STATUS_LABELS[last.status].toLowerCase()}, {formatHotelDateTime(last.createdAt)}</p>
              </div>
              <dl className="integration-status-counts">{OUTBOX_STATUSES.filter(status => counts[status]).map(status =>
                <div key={status}><dt>{STATUS_LABELS[status]}</dt><dd>{counts[status]}</dd></div>)}</dl>
            </li>)}</ul>}
      </section>
    </>}
    {review && <ReviewDialog {...review} onClose={unconfirmed => { setReview(null); if (unconfirmed) void load(); }}
      onDone={title => { setReview(null); toasts.push({ title, tone: "success" }); void load(); }}
      onChanged={message => { setReview(null); setChanged(message); void load(); }} />}
    <ToastStack controller={toasts} />
  </div>;
}

function ParkedRow({ message, canSkip, onReview }: { message: ParkedMessage; canSkip: boolean; onReview: (action: ReviewAction) => void }) {
  const name = nameOf(message);
  const canRetry = canRetryAgain(message.attempts);
  const skipBlocked = !canSkipPartner(message.partner) ? "Finance messages can't be skipped." : !canSkip ? "Only the Owner can skip a message." : "";
  return <li className="approval-row">
    <div className="approval-row-main">
      <h4>{name}</h4>
      <p>{problemText(message.lastError)}</p>
      {message.heldBack > 0 && <p><strong>{later(message.heldBack)}</strong> {message.heldBack === 1 ? "waits" : "wait"} for this one.</p>}
      <details className="integration-status-details"><summary>Details<span className="sr-only"> for {name}</span></summary>
        <p>From {readableName(message.source.table)}, record <code>{message.source.id}</code></p>
        <p>Message ID <code>{message.eventId}</code></p>
        {message.history.length > 0 && <>
          <p>{message.attempts > message.history.length ? message.history.length === 1 ? "Latest try" : `Latest ${message.history.length} tries` : "Every try"}</p>
          <ol>{message.history.map(entry => <li key={entry.attempt}>Try {entry.attempt}, {formatHotelDateTime(entry.finishedAt)}: {problemText(entry.errorCode)}</li>)}</ol></>}
      </details>
    </div>
    <dl className="approval-row-usage">
      <div><dt>Tries</dt><dd>{message.attempts} of {message.maxAttempts}</dd></div>
      <div><dt>Stopped</dt><dd>{formatHotelDateTime(message.parkedAt)}</dd></div>
    </dl>
    <div className="approval-row-actions">
      {canRetry && <button type="button" className="table-action view-action" onClick={() => onReview("retry")}>Try again<span className="sr-only"> {name}</span></button>}
      {!skipBlocked && <button type="button" className="table-action" onClick={() => onReview("skip")}>Skip<span className="sr-only"> {name}</span></button>}
      {!canRetry && <p className="muted">This message reached 100 tries and can&apos;t be tried again.</p>}
      {skipBlocked && <p className="muted">{skipBlocked}</p>}
    </div>
  </li>;
}

function ReviewDialog({ message, action, onClose, onDone, onChanged }: {
  message: ParkedMessage; action: ReviewAction; onClose: (unconfirmed: boolean) => void; onDone: (title: string) => void; onChanged: (message: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [waiting, setWaiting] = useState<{ id: string; eventType: string; sourceId: string }[]>([]);
  // Without the names, the count from the list still says how many wait.
  useInitialLoad(useCallback(async (signal?: AbortSignal) => {
    if (!message.heldBack) return;
    const response = await fetchPublic(`/api/admin/integration-outbox/${message.id}`, { cache: "no-store", signal }).catch(() => null);
    const body = response?.ok ? await readResponse(response).catch(() => null) : null;
    if (!signal?.aborted && Array.isArray(body?.data)) setWaiting(body.data);
  }, [message]));
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = useRef(false);
  // The same reason repeats the same request, so an unconfirmed change is never made twice.
  const attempt = useRef({ reason: "", key: "" });
  // The change may have been saved: closing the window then loads the latest list.
  const unconfirmed = useRef(false);
  const close = () => { if (!busy.current) onClose(unconfirmed.current); };
  const skip = action === "skip", held = message.heldBack;

  async function save() {
    if (busy.current) return;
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

  return <Modal isOpen onClose={close} title={skip ? "Skip this message?" : "Try this message again?"} className="integration-status-dialog"
    description={skip ? "You can’t undo this. HAVEN keeps the record." : "It goes back in line. Nothing is sent right now."}
    initialFocusRef={input} closeOnEscape={!saving} closeOnOverlayClick={!saving} showCloseButton={!saving}
    footer={<>
      <button type="button" className="btn btn-soft" onClick={close} disabled={saving}>Cancel</button>
      <button type="button" className={`btn ${skip ? "btn-accent danger-action" : "btn-accent"}`} onClick={() => void save()} disabled={saving}>
        {saving && <Loader2 className="spin" size={16} aria-hidden="true" />} {saving ? "Saving" : !skip ? "Try again" : held ? `Skip and release ${held} message${held === 1 ? "" : "s"}` : "Skip message"}</button>
    </>}>
    <div className="modal-stack">
      <ol className="modal-queue" aria-label="Messages in line">
        <li data-out={skip || undefined}><b>1</b><div>{nameOf(message)}<small>{message.source.id}</small></div><span>{skip ? "Never sent" : "Tries again"}</span></li>
        {waiting.map((next, index) => <li key={next.id}><b>{index + 2}</b><div>{readableName(next.eventType)}<small>{next.sourceId}</small></div>
          <span>{!skip ? "Waits" : index ? "Then this" : "Goes next"}</span></li>)}
      </ol>
      {held > waiting.length && <p>{waiting.length ? `${held - waiting.length} more` : later(held)} {held - waiting.length === 1 ? "waits" : "wait"} behind {waiting.length ? "these" : "this one"}.</p>}
      {!held && <p>No other message waits for this one.</p>}
      <label className="modal-field">{skip ? "Why skip it?" : "Reason"} (required)
        <textarea ref={input} rows={3} maxLength={500} required value={reason} disabled={saving}
          onChange={event => { setReason(event.target.value); setError(""); }} aria-invalid={Boolean(error)} aria-describedby={error ? "integration-status-error" : undefined} />
      </label>
      {error && <ModalNote id="integration-status-error" tone="bad" role="alert">{error}</ModalNote>}
    </div>
  </Modal>;
}
