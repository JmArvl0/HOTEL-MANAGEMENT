import { publicJson } from "@/lib/server-errors";
import { guardFailed, guardFinancial } from "@/lib/financial-route";
import { loadCashReview } from "@/lib/cash-review-read";

// Haven Cash Review for the Manager. The Owner keeps the reconciliation tables.
export async function GET() {
  const context = await guardFinancial(role => role === "manager", "Cash review here is for the Manager.");
  if (guardFailed(context)) return context;
  try { return publicJson({ data: await loadCashReview(context.client, context.actorId) }); }
  catch { return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 }); }
}
