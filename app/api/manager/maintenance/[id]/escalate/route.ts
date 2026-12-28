import { z } from "zod";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { canCoordinateOperations } from "@/lib/permissions";
import { guardManager, managerGuardFailed, managerRpcFailure } from "@/lib/manager-route";
import { autoRaise } from "@/lib/repair-priority";

const schema = z.object({ reason: z.string().trim().min(3).max(500) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardManager(canCoordinateOperations, "Manager coordination authority required.");
  if (managerGuardFailed(context)) return context;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Give a reason for escalation." }), { status: 400 });
  const { id } = await params;
  const { data, error: readError } = await context.client.from("maintenance_orders")
    .select("priority,status").eq("id", id).maybeSingle();
  if (readError || !data || ["critical", "urgent"].includes(data.priority) ||
      ["cancelled", "completed", "resolved"].includes(data.status)) {
    return publicJson({ error: "This repair cannot be raised. Refresh the order." }, { status: 409 });
  }
  const priority = autoRaise(data.priority, parsed.data.reason);
  const { error } = await context.client.rpc("manager_escalate_maintenance", {
    p_order_id: id, p_priority: priority, p_reason: parsed.data.reason, p_manager_user_id: context.actorId,
  });
  if (error) return managerRpcFailure(error, {}, "Unable to escalate this Maintenance issue.");
  return publicJson({ ok: true, priority });
}
