import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { servicePriority } from "@/lib/service-priority";

const schema = z.object({
  department: z.enum(["front_desk", "housekeeping", "maintenance"]),
  description: z.string().trim().min(3).max(1000),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (session.user.role !== "front_desk") return publicJson({ error: "Front Desk request access required." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Department and request details are required." }), { status: 400 });
  const id = (await params).id;
  const { data: stay } = await supabase.from("reservations").select("id,guest_id,status").eq("id", id).maybeSingle();
  if (!stay || !["confirmed", "checked_in"].includes(stay.status)) return publicJson({ error: "Requests require an upcoming or in-house reservation." }, { status: 409 });
  const { description, department } = parsed.data;
  const { priority, reason } = servicePriority(description, department);
  const { data, error } = await supabase.from("guest_requests").insert({
    reservation_id: stay.id, guest_id: stay.guest_id, request: description, department, priority, status: "open",
    approval_status: "approved", approved_by: session.user.id, approved_at: new Date().toISOString(),
  }).select("id,status").single();
  if (error) return publicJson({ error: "Unable to route request." }, { status: 409 });
  await supabase.from("audit_logs").insert({
    user_id: session.user.id, action: "front_desk_guest_request", entity_type: "guest_request", entity_id: String(data.id),
    after_data: { reservationId: id, description, department, priority, priorityReason: reason },
  });
  return publicJson({ data: { ...data, priority } }, { status: 201 });
}
