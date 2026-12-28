import { z } from "zod";
import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { addProgressPhoto, loadRepairEvidence, prepareRepairPhoto, readRepairJson, repairPhotoResponse } from "@/lib/repair-evidence";
import { publicJson } from "@/lib/server-errors";

type Context = { params: Promise<{ id: string }> };
const orderId = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const failure = () => publicJson({ error: "Repair history is temporarily unavailable." }, { status: 503 });
const missing = () => publicJson({ error: "Repair or photo not found." }, { status: 404 });

export async function GET(request: Request, { params }: Context) {
  const access = await guardManager(role => role === "manager" || role === "maintenance", "Repair history requires Maintenance or Manager access.");
  if (managerGuardFailed(access)) return access;
  const { id } = await params;
  if (!orderId.safeParse(id).success) return missing();
  const photoId = new URL(request.url).searchParams.get("photo");
  try {
    const db = access.client;
    const order = await db.from("maintenance_orders").select("guest_request_id").eq("id", id).maybeSingle();
    if (order.error) return failure();
    if (!order.data) return missing();
    if (photoId !== null) {
      if (!z.string().uuid().safeParse(photoId).success) return missing();
      const event = await db.from("maintenance_order_events").select("metadata,event_type")
        .eq("order_id", id).eq("id", photoId).maybeSingle();
      if (event.error) return failure();
      const entry = event.data;
      if (!(entry?.event_type === "reported" && entry.metadata?.repair?.hasPhoto === true)
        && !(entry?.event_type === "repair_photo" && entry.metadata?.hasPhoto === true)) return missing();
      return await repairPhotoResponse(db, "event", photoId);
    }
    const data = await loadRepairEvidence(db, id, order.data.guest_request_id);
    return publicJson({ data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return failure(); }
}

export async function POST(request: Request, { params }: Context) {
  const access = await guardManager(role => role === "maintenance", "Only the assigned technician can add a repair photo.");
  if (managerGuardFailed(access)) return access;
  const { id } = await params;
  if (!orderId.safeParse(id).success) return missing();
  const forbidden = () => publicJson({ error: "This repair is closed or assigned to someone else." }, { status: 403 });
  const invalid = () => publicJson({ error: "Choose a valid JPEG, PNG or WebP photo up to 5 MB and a note of up to 500 characters." }, { status: 400 });
  try {
    const order = await access.client.from("maintenance_orders").select("assigned_user_id,status").eq("id", id).maybeSingle();
    if (order.error) return failure();
    if (order.data?.assigned_user_id !== access.actorId || !["assigned", "in_progress", "waiting_parts", "deferred", "resolved"].includes(order.data.status)) return forbidden();
    const body = z.object({ photo: z.string().max(7_000_000), note: z.string().trim().max(500).optional() }).safeParse(await readRepairJson(request));
    if (!body.success) return invalid();
    const photo = await prepareRepairPhoto(body.data.photo).catch(() => null);
    if (!photo) return invalid();
    const saved = await addProgressPhoto(access.client, id, access.actorId, photo, body.data.note);
    if (!saved) return failure();
    return publicJson({ data: { saved: true } }, { status: 201 });
  } catch { return failure(); }
}
