import { loadArrivalsToday } from "@/lib/housekeeping-arrivals";
import { guardHousekeeping, housekeepingGuardFailed } from "@/lib/housekeeping-route";
import { canPerformHousekeeping } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";

// Which rooms need to be ready today, and by when. Read only, Housekeeping only.
export async function GET() {
  const context = await guardHousekeeping(canPerformHousekeeping);
  if (housekeepingGuardFailed(context)) return context;
  try { return publicJson({ data: await loadArrivalsToday(context.client) }); }
  catch { return publicJson({ error: "Today's arrivals are temporarily unavailable." }, { status: 503 }); }
}
