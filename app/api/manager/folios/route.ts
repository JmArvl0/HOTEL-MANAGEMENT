import { publicJson } from "@/lib/server-errors";
import { guardFailed, guardFinancial } from "@/lib/financial-route";
import { loadFolioDesk } from "@/lib/folios-read";

// Haven Folios for the Manager. The Owner keeps the full ledger.
export async function GET() {
  const context = await guardFinancial(role => role === "manager", "Guest folios here are for the Manager.");
  if (guardFailed(context)) return context;
  try { return publicJson({ data: await loadFolioDesk(context.client, context.actorId) }); }
  catch { return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 }); }
}
