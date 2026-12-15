import { publicJson } from "@/lib/server-errors";
import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { canReadMaintenanceHome, loadMaintenanceHome } from "@/lib/maintenance-home";

// What a technician should look at first: open work orders by urgency, preventive service due
// and repeat-problem rooms. Maintenance and Manager only; read only.
export async function GET() {
  const context = await guardManager(canReadMaintenanceHome, "Only Maintenance and Managers can view the maintenance home.");
  if (managerGuardFailed(context)) return context;
  try { return publicJson({ data: await loadMaintenanceHome(context.client, context.actorId) }); }
  catch { return publicJson({ error: "The maintenance overview is temporarily unavailable." }, { status: 503 }); }
}
