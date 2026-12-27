"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { useRecords } from "@/components/ui/use-records";
import { correctionSummary, peso } from "@/components/folios/folio-dialog";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { type Folio, type FolioDesk } from "@/lib/folios";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "@/components/maintenance/haven-repairs.css";
import "./haven-folios.css";

import { BillingDesk } from "./billing-desk";

const URL = "/api/manager/folios";

export default function HavenFolios({ search, setSearch, onReservation, revision = 0 }: { revision?: number; search: string; setSearch: (value: string) => void; onReservation?: (id: string) => void }) {
  const first = useRecords<FolioDesk>(URL, 0);
  const [fresh, setFresh] = useState<FolioDesk>();
  const [stale, setStale] = useState(false);
  const request = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const desk = fresh ?? first.data;

  async function reread() {
    const id = ++request.current;
    setRefreshing(true);
    try {
      const response = await fetchPublic(URL, { cache: "no-store" }), { data } = await readResponse(response);
      if (id !== request.current) return;
      if (!response.ok || !data) throw new Error();
      setFresh(data); setStale(false);
    } catch { if (id === request.current) setStale(true); }
    finally { if (id === request.current) setRefreshing(false); }
  }
  // A change in the linked stay must update the totals without losing the selected folio.
  const previousRevision = useRef(revision);
  const refreshLinkedStay = useEffectEvent(() => { void reread(); });
  useEffect(() => {
    if (previousRevision.current === revision) return;
    previousRevision.current = revision;
    refreshLinkedStay();
  }, [revision]);

  async function save(folio: Folio, request: { url: string; body: object }, idempotencyKey: string) {
    if (stale || refreshing || !desk?.assigned) throw new Error("Refresh the folio to check correction access.");
    const response = await fetchPublic(request.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...request.body, idempotencyKey }) });
    const body = await readResponse(response);
    if (!response.ok) { await reread(); throw new Error(body.error); }
    await reread();
    return correctionSummary(body.data);
  }
  const head = <header className="si-title"><div><h1>Billing &amp; payments</h1>
    {desk && <p className="gv-muted">{desk.assigned ? "Correction limit · " + peso(desk.limit) : "View only · Corrections require the Owner or an assigned Manager."}</p>}</div>
    {desk && <button type="button" className="si-button" disabled={refreshing} onClick={() => void reread()}>
      <RefreshCw size={16} aria-hidden />{refreshing ? "Refreshing…" : "Refresh"}</button>}</header>;
  if (!desk) return <section className="si-workspace gv hs hr hf" aria-label="Haven Folios">{head}{first.failed
    ? <div className="si-box si-empty" role="alert"><h3>Folios could not be loaded</h3><p>No amounts are shown because they could not be checked. Nothing was changed.</p><button className="si-button gv-retry" onClick={first.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
    : <div role="status" aria-label="Loading folios"><HavenSkeletonCard hasHeader /></div>}</section>;

  return <section className="si-workspace gv hs hr hf" aria-label="Guest folios">{head}
    {stale && <p role="alert" className="si-box hs-cleared">Refresh failed. Showing saved balances. Corrections are paused.</p>}
    <BillingDesk folios={desk.folios} search={search} setSearch={setSearch} save={save} onReservation={onReservation}
      canFix={desk.assigned && !stale && !refreshing} limit={desk.limit}
      retryRead={stale ? { refresh: reread, loading: refreshing } : undefined}
      readOnly={stale ? "Refresh to verify the current balance." : undefined} />
  </section>;
}
