"use client";

import { useEffect, useRef, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { FleetLegSummary } from "@/lib/dispatch";
import { formatHotelDateTime } from "@/lib/format";
import { followUpActions, openFollowUp, type FollowUpHistory } from "@/lib/transportation-follow-up";

const delivery = { review: "Check delivery", queued: "Queued", sending: "Sending", received: "Delivered", unconfirmed: "Delivery uncertain", local: "Local only" };
const reasons = { past_pickup: "Pickup date passed without completion", delivery: "Verify delivery with Fleet", declined: "Fleet declined or cancelled this leg" };

// Older WebViews and non-secure origins can expose getRandomValues without randomUUID.
function eventId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function History({ url }: { url: string }) {
  const [entries, setEntries] = useState<FollowUpHistory[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic(url, { signal: controller.signal, cache: "no-store" });
        const result = await readResponse(response);
        if (!response.ok || !Array.isArray(result.data)) throw new Error();
        if (!controller.signal.aborted) setEntries(result.data);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }
    void load();
    return () => controller.abort();
  }, [url]);
  if (failed) return <p role="alert">Could not load history. Close and reopen to retry.</p>;
  if (!entries) return <p role="status">Loading history…</p>;
  return <ol>{entries.map(entry => <li key={entry.event_id}>
    <strong>{followUpActions[entry.action]}</strong> · {entry.staff}
    <small>{formatHotelDateTime(entry.recorded_at)} PHT</small>
    <p>{entry.note}</p>
    {entry.next_follow_up_at && <small>Scheduled for {formatHotelDateTime(entry.next_follow_up_at)} PHT</small>}
  </li>)}</ol>;
}

type Props = { requestId: string; writable: boolean; stale: boolean; onLogged: () => void };
function LegLog({ requestId, item, writable, stale, onLogged }: Props & { item: FleetLegSummary }) {
  const { latest, leg } = item;
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState<{ previousId: string | null; action: string; note: string; time: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const retry = useRef<{ payload: string; eventId: string } | null>(null);
  const url = "/api/transportation/" + requestId + "/follow-ups";
  const changed = draft && draft.previousId !== (latest?.event_id ?? null);
  const resolved = draft?.action === "RESOLVED";
  async function save() {
    if (!draft || busy || stale || changed) return;
    const when = !resolved && draft.time ? new Date(draft.time + "+08:00") : null;
    if (when && !(when.getTime() > Date.now())) return setError("Choose a future time in Manila.");
    const input = { previousId: draft.previousId, leg, action: draft.action, note: draft.note.trim(), nextAt: when?.toISOString() ?? null };
    const payload = JSON.stringify(input);
    try {
      if (retry.current?.payload !== payload) retry.current = { payload, eventId: eventId() };
    } catch {
      return setError("Unable to create a secure entry ID. Open Haven over HTTPS in an updated browser. Your note was not sent.");
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, eventId: retry.current.eventId }) });
      if (response.status === 409) return setError("History changed. Refresh the list and review the latest entry.");
      if (response.status === 400) return setError("Check the note and choose a future time.");
      if (!response.ok || !(await readResponse(response)).saved) throw new Error();
      retry.current = null;
      setDraft(undefined);
      setShowHistory(true);
      onLogged();
    } catch { setError("Save unconfirmed. Check history or retry the same entry."); }
    finally { setBusy(false); }
  }
  return <div className="dp-log-leg">
    <div className="dp-controls dp-log-heading"><strong>{leg === "RETURN" ? "Return" : "Outbound"}</strong>
      <span>{delivery[item.delivery]}</span>{item.reference && <span>Fleet #{item.reference}</span>}
    </div>
    {item.reconciliation && <b className="dp-follow-flag">{reasons[item.reconciliation]}</b>}
    {latest && <div className="dp-contact-state" data-action={latest.action}>
      <strong>{followUpActions[latest.action]}</strong> · {formatHotelDateTime(latest.recorded_at)} PHT
      {latest.next_follow_up_at && <small>Follow up by {formatHotelDateTime(latest.next_follow_up_at)} PHT</small>}
    </div>}
    <div className="dp-controls">
      {writable && item.linked && !draft && <button type="button" className="si-button" disabled={stale}
        onClick={() => { setError(""); setDraft({ previousId: latest?.event_id ?? null, action: "CONTACT_ATTEMPT", note: "", time: "" }); }}>
        Record follow-up
      </button>}
      {latest && <button type="button" className="si-link" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>
        {showHistory ? "Hide history" : "View history"}
      </button>}
    </div>
    {draft && <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <label>Action<select disabled={busy} value={draft.action} onChange={event => setDraft({ ...draft, action: event.target.value })}>
        {Object.entries(followUpActions).map(([key, label]) => key !== "RESOLVED" || openFollowUp(latest)
          ? <option key={key} value={key}>{label}</option> : null)}
      </select></label>
      <label>Staff note<textarea required maxLength={1000} rows={3} disabled={busy} value={draft.note}
        placeholder={resolved ? "What resolved the issue?" : "Who did you contact and what happened?"}
        onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
      {!resolved && <label>Next follow-up (PHT, optional)<input type="datetime-local" value={draft.time} disabled={busy}
        onChange={event => setDraft({ ...draft, time: event.target.value })} /></label>}
      {(changed || error) && <p role="alert">{changed ? "Another entry was saved. Review history and reopen the form." : error}</p>}
      <div className="dp-controls">
        <button className="si-button primary" disabled={busy || stale || changed || !draft.note.trim()}>{busy ? "Saving…" : "Save entry"}</button>
        <button className="si-link" disabled={busy} type="button" onClick={() => setDraft(undefined)}>Cancel</button>
      </div>
    </form>}
    {showHistory && latest && <History key={latest.event_id} url={url + "?leg=" + leg} />}
  </div>;
}

export function ManualFollowUp({ legs, focus, ...props }: Props & { legs: FleetLegSummary[]; focus: string }) {
  return <section className="dp-log" aria-label="Manual follow-up">
    <h3>Manual follow-up</h3>
    <small>Staff only. Contact Fleet separately. Resolving a follow-up leaves the trip status unchanged.</small>
    {[...legs].sort((a, b) => Number(b.leg === focus) - Number(a.leg === focus)).map(item =>
      <LegLog key={item.leg} item={item} {...props} />)}
  </section>;
}
