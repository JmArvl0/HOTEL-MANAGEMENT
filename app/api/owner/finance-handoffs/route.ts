import { FINANCE_HANDOFF_FIELDS, FINANCE_HANDOFF_STATUSES } from "@/lib/finance-handoffs";
import { guardOwner, ownerGuardFailed } from "@/lib/owner-route";
import { publicJson } from "@/lib/server-errors";

/** Owner stand-in view of the Finance handoff records (newest first). */
export async function GET(request: Request) {
  const context = await guardOwner();
  if (ownerGuardFailed(context)) return context;
  const status = new URL(request.url).searchParams.get("status");
  let query = context.client.from("finance_handoffs").select(FINANCE_HANDOFF_FIELDS).order("created_at", { ascending: false }).limit(200);
  if (status === "open") query = query.in("status", ["ready_for_finance", "accepted"]);
  else if (status && (FINANCE_HANDOFF_STATUSES as readonly string[]).includes(status)) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) return publicJson({ error: "Finance records are unavailable. Refresh to try again." }, { status: 503 });
  return publicJson({ data: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
