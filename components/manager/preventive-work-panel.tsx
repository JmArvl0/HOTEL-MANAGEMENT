"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { formatStayDate } from "@/lib/format";
import { useCallback, useEffect, useState } from "react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import type { Role } from "@/lib/types";
import { SideTicket } from "@/components/ui/modal-parts";
import { Equipment } from "@/components/maintenance/equipment";
import { RefreshCw } from "lucide-react";
import "./preventive-work-panel.css";

type Link = { order_id: string; assetName: string; serviced_at: string | null; service_note: string | null; order: { status: string; assigned_user_id: string | null } | null };
export default function PreventiveWorkPanel({ role, actorId }: { role: Role; actorId: string }) {
  const [data, setData] = useState<{ links: Link[] } | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const dialogs = useActionDialogs();
  const load = useCallback(async (signal?: AbortSignal) => { try { const response = await fetchPublic("/api/maintenance/asset-work", { cache: "no-store", signal }); const body = await readResponse(response); if (!response.ok) throw new Error(body.error); setData(body.data); setError(""); } catch (e) { if (!signal?.aborted) setError(userMessage(e, "Unable to load preventive work.")); } }, []);
  useEffect(() => { const c = new AbortController(); queueMicrotask(() => { if (!c.signal.aborted) void load(c.signal); }); return () => c.abort(); }, [load]);
  async function save(payload: Record<string, unknown>) { setBusy(true); setError(""); try { const response = await fetchPublic("/api/maintenance/asset-work", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); const body = await readResponse(response); if (!response.ok) throw new Error(body.error); setMessage("Completed service recorded on the linked work order."); await load(); } catch (e) { setError(userMessage(e, "Unable to save preventive work.")); } finally { setBusy(false); } }
  async function record(link: Link) { const v = await dialogs.askForm({ title: "When was it serviced?", description: "Choose today or an earlier date.", aside: values => <><Equipment issue={link.assetName} className="service-dialog-art" /><h3>{link.assetName}</h3><SideTicket to="Maintenance" level="Serviced" tone="ok" text={String(values.note)} empty="No note" from={values.serviceDate ? formatStayDate(String(values.serviceDate)) : "Choose a date"} /></>, fields: [{ key: "serviceDate", label: "Service date", type: "date", required: true, defaultValue: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()) }, { key: "note", label: "Service note (optional)", type: "textarea" }], submitText: "Save service" }); if (v) await save({ ...v, action: "record_service", orderId: link.order_id }); }
  if (data?.links.length === 0 && !message && !error) return null;
  return <section className="si-workspace repair-service" aria-label="Linked service history">
    {dialogs.view}
    <div className="si-box">
      <header className="si-heading"><h2>Service &amp; equipment</h2>
        <button className="si-button" aria-label="Refresh linked service" title="Refresh linked service" disabled={busy} onClick={() => void load()}><RefreshCw size={16} aria-hidden /></button>
      </header>
      {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}{!data && !error && <p role="status">Loading linked work…</p>}
      {data?.links.map(link => {
        const mayRecord = !link.serviced_at && link.order?.status === "completed" && (role === "manager" || link.order.assigned_user_id === actorId);
        return <article key={link.order_id}>
          <Equipment issue={link.assetName} className="service-art" />
          <div><h3>{link.assetName}</h3>
            <p>{link.serviced_at ? `Serviced ${formatStayDate(link.serviced_at.slice(0,10))}` : link.order?.status === "completed" ? "Service record pending" : link.order ? "Work order · " + link.order.status.replaceAll("_", " ") : "Order unavailable"}</p>
            <details><summary>Order details</summary><p>Work order {link.order_id}</p>{link.service_note && <p>{link.service_note}</p>}</details>
          </div>
          {mayRecord && <button className="si-button" disabled={busy} onClick={() => void record(link)}>Record linked service</button>}
        </article>;
      })}
    </div>
  </section>;
}
