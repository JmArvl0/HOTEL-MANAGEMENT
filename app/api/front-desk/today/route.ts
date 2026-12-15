import { publicJson } from "@/lib/server-errors";
import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { canReadFrontDeskToday, loadFrontDeskToday } from "@/lib/front-desk-today";

// Today's arrivals, departures and transfers that still need action. Front Desk and Manager only.
export async function GET() {
  const context = await guardManager(canReadFrontDeskToday, "Only Front Desk and Managers can view today's front desk list.");
  if (managerGuardFailed(context)) return context;
  try { return publicJson({ data: await loadFrontDeskToday(context.client, context.role) }); }
  catch { return publicJson({ error: "Today's front desk list is temporarily unavailable." }, { status: 503 }); }
}
