import { publicJson } from "@/lib/server-errors";
import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { canReadFrontDeskToday, loadFrontDeskToday, loadDeskFollowUp } from "@/lib/front-desk-today";

// Today's arrivals, departures and transfers that still need action. Front Desk and Manager only.
export async function GET() {
  const context = await guardManager(canReadFrontDeskToday, "Only Front Desk and Managers can view today's front desk list.");
  if (managerGuardFailed(context)) return context;
  try {
    const [data, followUp] = await Promise.all([
      loadFrontDeskToday(context.client, context.role),
      context.role === "front_desk" ? loadDeskFollowUp(context.client, context.actorId) : undefined,
    ]);
    return publicJson({ data: { ...data, followUp } });
  }
  catch { return publicJson({ error: "Today's front desk list is temporarily unavailable." }, { status: 503 }); }
}
