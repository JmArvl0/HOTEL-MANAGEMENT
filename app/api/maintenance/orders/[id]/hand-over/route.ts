import { z } from "zod";
import { validationBody } from "@/lib/errors";
import { guardManager, managerGuardFailed, managerRpcFailure } from "@/lib/manager-route";
import { canHandOverRepair } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";

const schema = z.object({
  /** null leaves the repair for any technician. */
  assignedUserId: z.string().uuid().nullable(),
  reason: z.string().trim().min(3).max(500),
  expectedVersion: z.number().int().positive(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardManager(canHandOverRepair, "You don't have permission to perform this maintenance action.");
  if (managerGuardFailed(context)) return context;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Choose who takes this repair and write a short reason." }), { status: 400 });
  const { data, error } = await context.client.rpc("maintenance_hand_over_order", {
    p_order_id: (await params).id, p_assigned_user_id: parsed.data.assignedUserId, p_reason: parsed.data.reason,
    p_expected_version: parsed.data.expectedVersion, p_staff_user_id: context.actorId,
  });
  if (error) return managerRpcFailure(error, {
    WORK_ORDER_NOT_FOUND: "Work order not found.",
    WORK_ORDER_NOT_HANDED_OVER: "This repair can no longer be handed over.",
    WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN: "This order is assigned to another technician.",
    STALE_VERSION: "This repair has changed. Close this and check who has it now.",
    SAME_MAINTENANCE_ASSIGNEE: "This technician already has the repair.",
    FIXED_ORDER_NEEDS_TECHNICIAN: "Choose a technician to check and close this repair.",
    INVALID_MAINTENANCE_ASSIGNEE: "The selected account is not an active technician.",
  }, "Unable to hand over this repair.");
  return publicJson({ data });
}
