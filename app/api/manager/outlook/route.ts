import { publicJson } from "@/lib/server-errors";
import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { canReadManagerOutlook, loadManagerOutlook } from "@/lib/manager-outlook";

// The Manager's week ahead: 7-night occupancy, cleaning hours against rostered
// housekeeping hours, and the latest guest reviews. Manager only; read only.
export async function GET() {
  const context = await guardManager(canReadManagerOutlook, "Only Managers can view the week ahead.");
  if (managerGuardFailed(context)) return context;
  try { return publicJson({ data: await loadManagerOutlook(context.client) }); }
  catch { return publicJson({ error: "The week ahead is temporarily unavailable." }, { status: 503 }); }
}
