import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { getAuthenticatedSession } from "@/lib/authorization";
import { canAccess, canViewStaffDuty, isRetiredRole } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";
import { STAFF_DUTY_ROLES } from "@/lib/staff-duty";
import { supabase } from "@/lib/supabase";
import { sniffProofKind } from "@/lib/payment-proof";

const BUCKET = "profile-photos";
const MAX_INPUT = 5 * 1024 * 1024;
const MAX_OUTPUT = 256 * 1024;
const TTL = 3600;
const lookup = z.object({
  self: z.boolean().default(false),
  ids: z.array(z.string().uuid()).max(60).default([]),
  guestIds: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/)).max(60).default([]),
}).strict();
const objectKey = (id: string) => createHash("sha256").update("haven-profile/" + id).digest("hex") + ".webp";
const reply = (body: Record<string, unknown>, status = 200) =>
  publicJson(body, { status, headers: { "Cache-Control": "private, no-store" } });
const unavailable = () => reply({error: "Profile photos are unavailable. Try again shortly."}, 503);
type Client = NonNullable<typeof supabase>;

async function authorize(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session || isRetiredRole(session.user.role)) return reply({error:"Please sign in to continue."},401);
  const viewer = request.headers.get("x-haven-account-id");
  if (viewer && viewer !== session.user.id) return reply({error:"Your account changed. Refresh the page."},403);
  if (!supabase) return unavailable();
  return {client:supabase,user:session.user};
}

// Provision only on the first save. Check privacy again after a concurrent creation.
async function storage(db: Client, provision = false) {
  let bucket = await db.storage.getBucket(BUCKET);
  if (bucket.error && /not found|does not exist/i.test(bucket.error.message)) {
    if (!provision) return null;
    await db.storage.createBucket(BUCKET, {public:false, fileSizeLimit: MAX_OUTPUT, allowedMimeTypes:["image/webp"]});
    bucket = await db.storage.getBucket(BUCKET);
  }
  if (bucket.error || bucket.data?.public !== false) throw new Error("Private photo storage unavailable");
  return db.storage.from(BUCKET);
}

async function readJson(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

// Only the viewer, an active handover assignee, or a linked guest in the
// caller's guest directory. Never resolve a guest by their name, email or room.
export async function POST(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const {client, user} = access;
  const input = lookup.safeParse(await readJson(request, 10000));
  if (!input.success) return reply({error:"Please refresh these profiles."},400);
  const {ids, guestIds, self} = input.data;
  const photos: Record<string,string> = {}, guests: Record<string,string> = {};
  try {
    const bucket = await storage(client);
    if (!bucket) return reply({photos,guests,self:null});
    const links = new Map<string,string>();
    if (guestIds.length && canAccess(user.role,"guests")) {
      const result = await client.from("guests").select("id,user_account_id").in("id",guestIds);
      if (result.error) return unavailable();
      for (const row of result.data ?? []) if (row.user_account_id) links.set(row.id,row.user_account_id);
    }
    const duty = canViewStaffDuty(user.role) || ["owner","front_desk","housekeeping","maintenance"].includes(user.role) ? ids.filter(id=>id !== user.id) : [];
    const staff = new Set<string>();
    const customers = new Set<string>();
    const requested = [...new Set([...duty,...links.values()])];
    if (requested.length) {
      const accounts = await client.from("user_accounts").select("id,role,account_status").in("id",requested).eq("active",true);
      if (accounts.error) return unavailable();
      for (const account of accounts.data ?? []) {
        if (account.role === "guest") customers.add(account.id);
        else if (account.account_status === "active" && duty.includes(account.id) && STAFF_DUTY_ROLES.includes(account.role) && !isRetiredRole(account.role)) staff.add(account.id);
      }
    }
    if (ids.includes(user.id)) staff.add(user.id);
    const permitted = new Set([...staff,...[...links.values()].filter(id=>customers.has(id))]);
    if (self) permitted.add(user.id);
    const urls = new Map<string,string>();
    if (permitted.size) {
      const signed = await bucket.createSignedUrls([...permitted].map(objectKey), TTL);
      if (signed.error) return unavailable();
      for (const row of signed.data) if (!row.error && row.path && row.signedUrl) urls.set(row.path,row.signedUrl);
    }
    for (const id of staff) {
      const url = urls.get(objectKey(id));
      if (url) photos[id] = url;
    }
    for (const [id,account] of links) {
      const url = customers.has(account) && urls.get(objectKey(account));
      if (url) guests[id] = url;
    }
    return reply({photos,guests,self:self ? urls.get(objectKey(user.id)) ?? null : null});
  } catch { return unavailable(); }
}

async function decode(value: string) {
  const match = /^data:image\/(jpeg|png|webp);base64,/.exec(value);
  if (!match) return null;
  const raw = Buffer.from(value.slice(match[0].length),"base64");
  if (raw.length > MAX_INPUT || sniffProofKind(raw) !== match[1]) return null;
  const image = sharp(raw,{limitInputPixels:25_000_000, failOn:"warning"});
  const info = await image.metadata();
  if ((info.pages ?? 1) !== 1 || info.format !== match[1]) return null;
  // Re-encode pixels only. No original filename, EXIF, location or extra frames.
  const photo = await image.rotate().resize(320,320,{fit:"cover",withoutEnlargement:true}).webp({quality:86}).toBuffer();
  return photo.length <= MAX_OUTPUT ? photo : null;
}

export async function PUT(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const body = z.object({photo:z.string()}).strict().safeParse(await readJson(request, 7_000_000));
  const bytes = body.success ? await decode(body.data.photo).catch(()=>null) : null;
  if (!bytes) return reply({error:"Choose a still JPG, PNG or WebP up to 5 MB."},400);
  try {
    const bucket = await storage(access.client,true);
    if (!bucket) return unavailable();
    const key = objectKey(access.user.id);
    const saved = await bucket.upload(key,bytes,{contentType:"image/webp",cacheControl:"0",upsert:true});
    if (saved.error) return unavailable();
    const link = await bucket.createSignedUrl(key,TTL,{cacheNonce:crypto.randomUUID()});
    if (link.error) return reply({error:"Photo saved. Refresh to load it."},503);
    return reply({self:link.data.signedUrl});
  } catch { return unavailable(); }
}

export async function DELETE(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  try {
    const bucket = await storage(access.client);
    if (bucket && (await bucket.remove([objectKey(access.user.id)])).error) return unavailable();
    return reply({self:null});
  } catch { return unavailable(); }
}
