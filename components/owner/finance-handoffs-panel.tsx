"use client";

import { useRef, useState } from "react";
import { hotelRequest, useHotelResource } from "@/components/manager/hotel-operations-client";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";

type Handoff = {
  id: string; kind: "refund_request" | "cash_shift" | "operating_day"; source_id: string; business_date: string;
  amount_centavos: number; currency: string; status: string; finance_reference: string | null; decision_note: string | null;
  payload: Record<string, unknown>;
};
type Outcome = "accepted" | "paid" | "rejected";

const kindLabel: Record<Handoff["kind"], string> = { refund_request: "Refund", cash_shift: "Closed drawer", operating_day: "Closed operating day" };
const statusLabel: Record<string, string> = { ready_for_finance: "Sent to Finance", accepted: "Accepted by Finance", paid: "Paid by Finance", rejected: "Returned by Finance" };

/**
 * Owner stand-in for the separate Finance subsystem: lists the records the
 * hotel handed off and records Finance's outcome. A paid refund settles the
 * refund through the existing refund process.
 */
export default function FinanceHandoffsPanel() {
  const { data, error, loading, refresh } = useHotelResource<Handoff[]>("/api/owner/finance-handoffs?status=open");
  const [selected, setSelected] = useState<{ id: string; outcome: Outcome } | null>(null);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [status, setStatus] = useState("");
  const attempt = useRef<{ id: string; outcome: Outcome; key: string } | null>(null);

  function choose(id: string, outcome: Outcome) {
    setSelected({ id, outcome }); setReference(""); setNote(""); setFailure(""); setStatus("");
  }

  async function record() {
    if (!selected || busy) return;
    if (attempt.current?.id !== selected.id || attempt.current.outcome !== selected.outcome) attempt.current = { ...selected, key: crypto.randomUUID() };
    setBusy(true); setFailure("");
    try {
      await hotelRequest(`/api/owner/finance-handoffs/${selected.id}/outcome`, {
        status: selected.outcome, reference: reference.trim() || undefined, note: note.trim() || undefined, idempotencyKey: attempt.current.key,
      });
      attempt.current = null; setSelected(null); setStatus("Finance outcome recorded.");
      await refresh();
    } catch (cause) {
      setFailure(userMessage(cause, "The Finance outcome could not be confirmed. Retry with the same details."));
    } finally { setBusy(false); }
  }

  return <section className="hotel-ops" aria-label="Finance handoffs">
    <h3>Finance handoffs</h3>
    <p>Refunds, closed drawers and closed days go to Finance. Record Finance&apos;s outcome here until Finance can send it directly.</p>
    {(failure || error) && <p role="alert">{failure || error}</p>}
    {status && <p role="status">{status}</p>}
    {loading && !data && <p role="status">Loading Finance records…</p>}
    {data && data.length === 0 && <p>No records are waiting for Finance.</p>}
    {data && data.length > 0 && <ul className="hotel-ops-list">
      {data.map(item => <li key={item.id}>
        <strong>{kindLabel[item.kind]} · {formatPeso(item.amount_centavos / 100)}</strong>
        <span>{statusLabel[item.status] ?? item.status} · Business date {item.business_date}{item.kind === "refund_request" && item.payload.confirmationNumber ? ` · ${String(item.payload.confirmationNumber)}` : ""}</span>
        <div className="btn-row">
          {item.status === "ready_for_finance" && <button type="button" className="btn btn-soft" disabled={busy} onClick={() => choose(item.id, "accepted")}>Accepted</button>}
          {item.kind === "refund_request" && <button type="button" className="btn btn-soft" disabled={busy} onClick={() => choose(item.id, "paid")}>Paid</button>}
          <button type="button" className="btn btn-soft" disabled={busy} onClick={() => choose(item.id, "rejected")}>Rejected</button>
        </div>
        {selected?.id === item.id && <div className="hotel-ops-fields">
          <label>Finance reference{selected.outcome === "paid" ? " (required)" : ""}
            <input value={reference} maxLength={120} onChange={event => setReference(event.target.value)} disabled={busy} />
          </label>
          {selected.outcome === "rejected" && <label>Finance reason (required)
            <textarea value={note} maxLength={500} onChange={event => setNote(event.target.value)} disabled={busy} />
          </label>}
          <div className="btn-row">
            <button type="button" className="btn btn-accent" disabled={busy || (selected.outcome === "paid" && reference.trim().length < 2) || (selected.outcome === "rejected" && note.trim().length < 3)} onClick={() => void record()}>
              Record {selected.outcome === "paid" ? "payout" : selected.outcome === "accepted" ? "acceptance" : "rejection"}
            </button>
            <button type="button" className="btn btn-soft" disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
          </div>
        </div>}
      </li>)}
    </ul>}
  </section>;
}
