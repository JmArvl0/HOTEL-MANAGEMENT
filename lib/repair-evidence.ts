import sharp from "sharp";
import { z } from "zod";
import { supabase } from "@/lib/supabase";
import { PROOF_MAX_BYTES, sniffProofKind } from "@/lib/payment-proof";
import { publicJson } from "@/lib/server-errors";
import { IMPACT_FLAGS, isEquipment } from "@/lib/repair-priority";

// Private, service-role only. Do not mix guest evidence with public room images.
const BUCKET = "repair-evidence";
const INPUT_LIMIT = 7_100_000;
const OUTPUT_LIMIT = 1_500_000;
type Database = NonNullable<typeof supabase>;
const repair = z.object({
  equipment: z.string().max(48).refine(isEquipment),
  issue: z.string().max(1000),
  priority: z.enum(["low", "normal", "high", "urgent", "critical"]),
  reason: z.string().max(500),
  flags: z.array(z.enum(IMPACT_FLAGS)).max(IMPACT_FLAGS.length),
  hasPhoto: z.boolean(),
});

export async function readRepairJson(request: Request): Promise<unknown> {
  if (!request.body || Number(request.headers.get("content-length")) > INPUT_LIMIT) return null;
  const stream = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const chunk = await stream.read();
      if (chunk.done) break;
      length += chunk.value.length;
      if (length > INPUT_LIMIT) { await stream.cancel(); return null; }
      chunks.push(chunk.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch { return null; }
  finally { stream.releaseLock(); }
}

/** Return only re-encoded pixels. Original names, EXIF, GPS and extra frames never reach storage. */
export async function prepareRepairPhoto(photo?: string | null): Promise<string | null> {
  if (!photo) return null;
  const prefix = /^data:image\/(jpeg|png|webp);base64,/.exec(photo);
  if (!prefix || photo.length > 7_000_000) throw Error("INVALID_PHOTO");
  const bytes = Buffer.from(photo.slice(prefix[0].length), "base64");
  if (bytes.length > PROOF_MAX_BYTES || sniffProofKind(bytes) !== prefix[1]) throw Error("INVALID_PHOTO");
  const image = sharp(bytes, { limitInputPixels: 25_000_000, failOn: "warning" });
  const source = await image.metadata();
  if (source.format !== prefix[1] || (source.pages ?? 1) !== 1) throw Error("INVALID_PHOTO");
  const webp = await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 81 }).toBuffer();
  if (webp.length > OUTPUT_LIMIT) throw Error("INVALID_PHOTO");
  return webp.toString("base64");
}

async function storage(db: Database, provision: boolean) {
  let bucket = await db.storage.getBucket(BUCKET);
  // Only provision on first upload. Recheck so a concurrent creator cannot substitute a public bucket.
  if (provision && !bucket.data && bucket.error && /not found|does not exist/i.test(bucket.error.message)) {
    await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: OUTPUT_LIMIT, allowedMimeTypes: ["image/webp"] });
    bucket = await db.storage.getBucket(BUCKET);
  }
  if (bucket.error || bucket.data?.public !== false) throw Error("PRIVATE_STORAGE_UNAVAILABLE");
  return db.storage.from(BUCKET);
}

async function upload(db: Database, key: string, photo: string) {
  const bucket = await storage(db, true);
  const { error } = await bucket.upload(key, Buffer.from(photo, "base64"), {
    contentType: "image/webp", cacheControl: "0", upsert: false,
  });
  if (!error) return;
  // Replays cannot replace the first photo. Only a byte-identical retry succeeds.
  if (/already exists|duplicate/i.test(error.message)) {
    const prior = await bucket.download(key);
    if (prior.data && Buffer.from(await prior.data.arrayBuffer()).equals(Buffer.from(photo, "base64"))) return;
  }
  throw Error("EVIDENCE_UPLOAD_FAILED");
}

const guestKey = (id: string) => "requests/" + id + ".webp";
const eventKey = (id: string) => "events/" + id + ".webp";

export async function repairPhotoResponse(db: Database, source: "request" | "event", id: string) {
  const bucket = await storage(db, false);
  const { data, error } = await bucket.download(source === "request" ? guestKey(id) : eventKey(id));
  if (error || !data) return publicJson({ error: "The photo is unavailable." }, { status: 404 });
  return new Response(data, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" } });
}

type Report = {
  orderId: string; actorId: string; idempotencyKey: string; equipment: string; issue: string;
  priority: string; reason: string; flags: string[]; photo: string | null;
};
export async function saveRepairEvidence(input: Report) {
  if (!supabase) return false;
  const { orderId, actorId, photo, idempotencyKey } = input;
  const record = repair.parse({ ...input, hasPhoto: !!photo });
  // The create RPC can return a pre-existing ID. Do not let another reporter or replay amend it.
  const order = await supabase.from("maintenance_orders").select("id,issue")
    .eq("id", orderId).eq("reported_by", actorId).eq("idempotency_key", idempotencyKey).maybeSingle();
  if (order.error || order.data?.issue !== input.issue) return false;
  const event = await supabase.from("maintenance_order_events").select("id,metadata")
    .eq("order_id", orderId).eq("actor_user_id", actorId).eq("event_type", "reported").maybeSingle();
  if (event.error || !event.data) return false;
  const existing = event.data.metadata?.repair;
  if (existing) {
    const original = repair.safeParse(existing);
    if (!original.success || JSON.stringify(original.data) !== JSON.stringify(record)) return false;
    if (photo) await upload(supabase, eventKey(event.data.id), photo);
    return true;
  }
  let stored = !photo;
  if (photo) {
    try { await upload(supabase, eventKey(event.data.id), photo); stored = true; }
    catch { record.hasPhoto = false; }
  }
  const saved = await supabase.from("maintenance_order_events")
    .update({ metadata: { ...event.data.metadata, repair: record } })
    .eq("id", event.data.id).is("metadata->repair", null).select("id").maybeSingle();
  if (!stored || saved.error) return false;
  if (saved.data) return true;
  // A simultaneous retry can win the compare-and-set. Read back before showing a partial-save warning.
  const latest = await supabase.from("maintenance_order_events").select("metadata").eq("id", event.data.id).maybeSingle();
  const original = repair.safeParse(latest.data?.metadata?.repair);
  return !latest.error && original.success && JSON.stringify(original.data) === JSON.stringify(record);
}

export async function saveGuestRepairPhoto(input: { requestId: string; actorId: string; photo: string }) {
  if (!supabase) return false;
  const { requestId, actorId, photo } = input;
  const request = await supabase.from("guest_requests").select("id, reservations!inner(user_id)")
    .eq("id", requestId).eq("department", "maintenance").eq("reservations.user_id", actorId).maybeSingle();
  if (request.error || !request.data) return false;
  await upload(supabase, guestKey(requestId), photo);
  return true;
}

export async function addProgressPhoto(db: Database, orderId: string, actorId: string, photo: string, note?: string) {
  const id = crypto.randomUUID();
  await upload(db, eventKey(id), photo);
  const active = await db.from("maintenance_orders").select("id").eq("id", orderId)
    .eq("assigned_user_id", actorId).in("status", ["assigned", "in_progress", "waiting_parts", "deferred", "resolved"]).maybeSingle();
  if (!active.error && active.data) {
    const saved = await db.from("maintenance_order_events").insert({
      id, order_id: orderId, actor_user_id: actorId, event_type: "repair_photo",
      note: note || null, metadata: { hasPhoto: true },
    });
    if (!saved.error) return true;
  }
  await db.storage.from(BUCKET).remove([eventKey(id)]);
  return false;
}

export async function loadRepairEvidence(db: Database, orderId: string, guestId: string | null) {
  const events = await db.from("maintenance_order_events")
    .select("id,event_type,note,created_at,metadata,actor:user_accounts(name)")
    .eq("order_id", orderId).order("created_at", { ascending: false });
  if (events.error) throw Error("EVENTS_UNAVAILABLE");
  const history = events.data.map(row => {
    const item = repair.safeParse(row.metadata?.repair);
    const report = item.success ? item.data : null;
    const progress = row.event_type === "repair_photo";
    const actor = Array.isArray(row.actor) ? row.actor[0] : row.actor;
    return {
      id: row.id as string, kind: row.event_type === "reported" ? "report" : progress ? "progress" : "event",
      event: row.event_type, issue: report?.issue ?? (row.event_type === "reported" ? row.note : null),
      note: row.event_type === "reported" ? null : row.note, at: row.created_at, reporter: actor?.name ?? null,
      equipment: report?.equipment ?? null, priority: report?.priority ?? null,
      reason: report?.reason ?? null, flags: report?.flags ?? [],
      photoUrl: report?.hasPhoto || (progress && row.metadata?.hasPhoto === true)
        ? "/api/maintenance/orders/" + encodeURIComponent(orderId) + "/evidence?photo=" + row.id : null,
    };
  });
  if (guestId) {
    const guest = await db.from("guest_requests").select("id,request,created_at,requested_action")
      .eq("id", guestId).eq("department", "maintenance").maybeSingle();
    if (guest.error) throw Error("GUEST_REPORT_UNAVAILABLE");
    if (guest.data) {
      const parsed = repair.safeParse(guest.data.requested_action?.repair);
      const data = parsed.success ? parsed.data : null;
      history.push({
        id: guestId, event: "reported", kind: "report", at: guest.data.created_at, reporter: "Guest",
        issue: data?.issue || guest.data.request, note: null, equipment: data?.equipment ?? null,
        priority: data?.priority ?? null, reason: data?.reason ?? null, flags: data?.flags ?? [],
        photoUrl: data?.hasPhoto ? "/api/maintenance/requests/" + guestId + "/photo" : null,
      });
    }
  }
  return history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
