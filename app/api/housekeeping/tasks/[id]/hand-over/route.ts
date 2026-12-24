import { z } from "zod";
import { validationBody } from "@/lib/errors";
import { guardHousekeeping, housekeepingGuardFailed, housekeepingRpcFailure } from "@/lib/housekeeping-route";
import { canHandOverHousekeeping } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";

const schema = z.object({
  /** null leaves the task for anyone on the team. */
  assignedUserId: z.string().uuid().nullable(),
  reason: z.string().trim().min(3).max(500),
  expectedVersion: z.number().int().positive(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardHousekeeping(canHandOverHousekeeping);
  if (housekeepingGuardFailed(context)) return context;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Choose who takes this task and write a short reason." }), { status: 400 });
  const { data, error } = await context.client.rpc("housekeeping_hand_over_task", {
    p_task_id: (await params).id, p_assigned_user_id: parsed.data.assignedUserId, p_reason: parsed.data.reason,
    p_expected_version: parsed.data.expectedVersion, p_staff_user_id: context.actorId,
  });
  if (error) return housekeepingRpcFailure(error, {
    TASK_NOT_HANDED_OVER: "This task can no longer be handed over.",
    TASK_ASSIGNED_TO_ANOTHER_WORKER: "This task is assigned to another worker.",
    STALE_VERSION: "This task has changed. Close this and check who has it now.",
    SAME_HOUSEKEEPING_ASSIGNEE: "This person already has the task.",
    INVALID_HOUSEKEEPING_ASSIGNEE: "The selected account is not an active Housekeeping employee.",
  }, "Unable to hand over this task.");
  return publicJson({ data });
}
