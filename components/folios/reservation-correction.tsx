"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useRecords } from "@/components/ui/use-records";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { Folio } from "@/lib/folios";
import { correctionSummary, FolioDialog, stayText } from "./folio-dialog";

type Snapshot = { folio: Folio; canAdjust: boolean; limit: number | null };

/** A reservation does not have the complete charge ledger, latest assignment or per-change limit. */
export default function ReservationCorrection({ reservationId, chargeId, owner, onClose, onSaved }: {
  reservationId: string; chargeId?: string; owner: boolean; onClose: () => void; onSaved: () => void;
}) {
  const url = "/api/staff/reservations/" + encodeURIComponent(reservationId) + "?view=correction";
  const first = useRecords<Snapshot>(url, 0);
  const [fresh, update] = useState<Snapshot>();
  const [stale, setStale] = useState(false);
  const [reading, setReading] = useState(false);
  const current = fresh ?? first.data;
  async function refresh() {
    setReading(true);
    try {
      const result = await fetchPublic(url, { cache: "no-store" });
      const { data } = await readResponse(result);
      if (!result.ok || data?.folio?.reservationId !== reservationId) throw new Error();
      update(data); setStale(false);
    } catch { setStale(true); }
    finally { setReading(false); }
  }
  if (!current || current.folio.reservationId !== reservationId) return <Modal title="Folio correction" isOpen onClose={onClose}>
    {!first.failed && !current ? <p role="status">Checking balance…</p> :
      <><p role="alert">Unable to verify this folio.</p><button type="button" className="btn btn-soft" onClick={first.retry}>Try again</button></>}
  </Modal>;
  const { folio, limit } = current;
  const allowed = current.canAdjust && (owner || Number.isFinite(limit)) && !stale && !reading;
  return <FolioDialog startFix initialCharge={chargeId} folio={folio} stay={stayText(folio)}
    limit={owner ? Infinity : limit ?? 0} canFix={allowed} onClose={onClose}
    retryRead={stale ? { refresh, loading: reading } : undefined}
    save={async (record, request, idempotencyKey) => {
      if (!allowed || record.id !== folio.id) throw new Error("Refresh the folio to check correction access.");
      const result = await fetchPublic(request.url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request.body, idempotencyKey }) });
      const body = await readResponse(result);
      await refresh();
      if (!result.ok) throw new Error(body.error);
      onSaved();
      return correctionSummary(body.data);
    }} />;
}
