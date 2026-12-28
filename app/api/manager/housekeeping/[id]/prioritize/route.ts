import { z } from "zod";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { canCoordinateOperations } from "@/lib/permissions";
import { guardManager, managerGuardFailed, managerRpcFailure } from "@/lib/manager-route";
import { cleaningPriority } from "@/lib/service-priority";
import { hotelToday } from "@/lib/booking";

const schema = z.object({ reason: z.string().trim().min(3).max(500) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardManager(canCoordinateOperations, "Manager coordination authority required.");
  if (managerGuardFailed(context)) return context;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Describe what changed." }), { status: 400 });
  const id = (await params).id;
  const { data: task, error: readError } = await context.client.from("housekeeping_tasks")
    .select("id,room_id,task,task_type,priority,status,service_due_at,service_outcome")
    .eq("id", id).maybeSingle();
  if (readError) return publicJson({ error: "Unable to check this task." }, { status: 503 });
  if (!task) return publicJson({ error: "Task not found." }, { status: 404 });
  const today = hotelToday();
  const arrival = task.room_id ? await context.client.from("reservations")
    .select("check_in,expected_arrival").eq("room_id", task.room_id).eq("check_in", today)
    .in("status", ["confirmed", "pending"]).order("expected_arrival", { nullsFirst: false }).limit(1).maybeSingle() : null;
  if (arrival?.error) return publicJson({ error: "Unable to verify the expected arrival." }, { status: 503 });
  const { priority } = cleaningPriority({
    ...task, next_arrival: arrival?.data?.check_in, next_arrival_time: arrival?.data?.expected_arrival,
  }, parsed.data.reason, today);
  const { error } = await context.client.rpc("manager_prioritize_housekeeping", {
    p_task_id: id, p_priority: priority, p_reason: parsed.data.reason, p_manager_user_id: context.actorId,
  });
  if (error) return managerRpcFailure(error, {}, "Unable to coordinate this Housekeeping task.");
  return publicJson({ ok: true, priority });
}
