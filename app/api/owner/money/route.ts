import { guardOwner, ownerGuardFailed } from "@/lib/owner-route";
import { loadOwnerMoney } from "@/lib/owner-money-read";
import { publicJson } from "@/lib/server-errors";

/** Haven Money for the Owner. Read only: every save uses the route that already owns it. */
export async function GET() {
  const context = await guardOwner();
  if (ownerGuardFailed(context)) return context;
  try { return publicJson({ data: await loadOwnerMoney(context.client, context.actorId) }, { headers: { "Cache-Control": "private, no-store" } }); }
  catch { return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 }); }
}
