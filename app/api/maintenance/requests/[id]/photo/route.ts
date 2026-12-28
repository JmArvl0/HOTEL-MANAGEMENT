import { z } from "zod";
import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { repairPhotoResponse } from "@/lib/repair-evidence";
import { publicJson } from "@/lib/server-errors";

const unavailable = () => publicJson({ error: "The repair photo is temporarily unavailable." }, { status: 503 });
const missing = () => publicJson({ error: "No repair photo found." }, { status: 404 });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await guardManager(role => ["manager", "front_desk", "maintenance", "guest"].includes(role), "No access to guest repair photos.");
  if (managerGuardFailed(access)) return access;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return missing();
  try {
    const db = access.client;
    let query = db.from("guest_requests").select("id,approval_status,requested_action,reservations!inner(user_id)")
      .eq("id", id).eq("department", "maintenance");
    if (access.role === "guest") query = query.eq("reservations.user_id", access.actorId);
    const result = await query.maybeSingle();
    if (result.error) return unavailable();
    if (result.data?.requested_action?.repair?.hasPhoto !== true) return missing();
    if (access.role === "maintenance") {
      if (result.data.approval_status !== "approved") return missing();
      const order = await db.from("maintenance_orders").select("id").eq("guest_request_id", id).maybeSingle();
      if (order.error) return unavailable();
      if (!order.data) return missing();
    }
    return await repairPhotoResponse(db, "request", id);
  } catch { return unavailable(); }
}
