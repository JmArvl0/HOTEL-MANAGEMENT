"use client";

import { useState, type FormEvent } from "react";
import { hotelRequest, useHotelResource } from "@/components/manager/hotel-operations-client";
import { userMessage } from "@/lib/errors";
import type { ManagerCorrectionLimit as Limit } from "@/lib/hotel-operations";

const endpoint = "/api/owner/correction-limit";
const peso = (value: number) => value.toLocaleString("en-PH", { style: "currency", currency: "PHP" });

// Owner-editable per-correction limit for the day-close Manager. The SQL RPCs enforce it;
// a Manager correction above it is refused and must be made by the Owner.
export default function ManagerCorrectionLimit() {
  const { data, error, loading, refresh, setData } = useHotelResource<Limit>(endpoint);
  const [draft, setDraft] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState("");
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  const current = data ? Number(data.limit) : null;
  const value = draft ?? (current === null ? "" : current.toFixed(2));
  const parsed = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(parsed) && parsed >= 0 && parsed <= 10000000 && /^\d+(\.\d{1,2})?$/.test(value.trim());

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !valid || saving) return;
    setSaving(true);
    setStatus("");
    setFailure("");
    try {
      setData(await hotelRequest<Limit>(endpoint, { limit: parsed, expectedVersion: data.version, reason: reason.trim() }, "PUT"));
      setDraft(null);
      setReason("");
      setStatus("Manager correction limit saved.");
    } catch (cause) {
      setFailure(userMessage(cause, "Unable to save the Manager correction limit."));
    } finally {
      setSaving(false);
    }
  }

  return <section className="hotel-ops" aria-label="Manager correction limit">
    <h3>Manager correction limit</h3>
    <p>The day-close Manager can correct, reverse or adjust a folio up to this amount per correction. Anything above it must be done by you.{current !== null && ` Current limit: ${peso(current)}.`}</p>
    {(failure || error) && <p role="alert">{failure || error}</p>}
    {status && <p role="status">{status}</p>}
    {loading && <p role="status">Loading limit…</p>}
    {data && <form onSubmit={save}>
      <div className="hotel-ops-fields">
        <label>Limit per correction (PHP)
          <input inputMode="decimal" value={value} onChange={event => setDraft(event.target.value)} disabled={saving || loading} aria-invalid={!valid} />
        </label>
      </div>
      <label>Reason for change<input value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required disabled={saving || loading} /></label>
      <div className="btn-row">
        <button type="submit" className="btn btn-accent" disabled={loading || saving || !valid || reason.trim().length < 3 || draft === null || parsed === current}>Save limit</button>
        <button type="button" className="btn btn-soft" disabled={loading || saving} onClick={() => { setFailure(""); void refresh(); }}>Refresh limit</button>
      </div>
    </form>}
    {!data && error && <div className="btn-row"><button type="button" className="btn btn-soft" disabled={loading} onClick={() => void refresh()}>Retry limit</button></div>}
  </section>;
}
