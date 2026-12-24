import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { Repair, RepairAction } from "@/lib/repairs";

/** Sends one repair step. Throws the message to show when it was not saved. */
export async function sendRepairStep(order: Repair, action: RepairAction, payload: Record<string, unknown>) {
  const url = action === "escalate" ? `/api/manager/maintenance/${order.id}/escalate` : `/api/maintenance/orders/${order.id}/${action === "handover" ? "hand-over" : action}`;
  const response = await fetchPublic(url, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const body = await readResponse(response);
  if (!response.ok) throw new Error(body.error);
}
