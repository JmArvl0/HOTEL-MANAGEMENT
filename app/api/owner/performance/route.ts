import { publicJson } from "@/lib/server-errors";
import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { canReadBusinessPerformance, loadBusinessPerformance } from "@/lib/analytics/performance-data";

// Owner-only business results: occupancy, ADR, RevPAR, room revenue, sources and cancellations.
export async function GET() {
  const context = await guardManager(canReadBusinessPerformance, "Only the Owner can view business performance.");
  if (managerGuardFailed(context)) return context;
  try { return publicJson({ data: await loadBusinessPerformance(context.client) }); }
  catch { return publicJson({ error: "Business performance is temporarily unavailable." }, { status: 503 }); }
}
