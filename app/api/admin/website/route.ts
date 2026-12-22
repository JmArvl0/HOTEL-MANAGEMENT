import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guardAdmin, adminGuardFailed } from "@/lib/admin-route";
import { websiteContentSchema, websiteDocumentLimit } from "@/lib/website-content";
import { websiteContentFailure } from "@/lib/website-content-route";
import { getPublishedLocation } from "@/lib/location-content-server";
import { getPublicBookingInformation } from "@/lib/public-booking-information-server";

export async function GET() {
  const context = await guardAdmin(); if (adminGuardFailed(context)) return context;
  const [{ data, error }, location] = await Promise.all([context.client.rpc("website_landing_admin", { p_actor: context.actorId }), getPublishedLocation()]);
  if (error || !data) return websiteContentFailure(error ?? { message: "Unavailable" });
  const draft = websiteContentSchema.safeParse(data.draft);
  const published = websiteContentSchema.safeParse(data.published);
  if (!published.success || !draft.success) return publicJson({
    error: !published.success ? "Published content needs recovery. Editing is paused to protect the original. Ask an administrator to repair the saved record."
      : "The saved draft could not be read. Restore the published copy or ask an administrator to recover the draft.",
    restoreVersion: published.success ? data.version : null,
  }, { status:409, headers:{ "Cache-Control":"no-store" } });
  return publicJson({ data: { ...data, draft:draft.data, published:published.data }, location:location.content.hotel,
    locationUnavailable:location.unavailable, information:await getPublicBookingInformation() },
    { headers:{ "Cache-Control":"no-store" } });
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), version: z.number().int().positive(), content: websiteContentSchema }),
  z.object({ action: z.literal("publish"), version: z.number().int().positive(), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("discard"), version: z.number().int().positive() }),
]);
export async function POST(request: Request) {
  const context = await guardAdmin(); if (adminGuardFailed(context)) return context;
  const text = await request.text();
  if (Buffer.byteLength(text) > websiteDocumentLimit + 2048) return publicJson({ error: "Shorten the website copy before saving." }, { status: 413 });
  let json: unknown; try { json = JSON.parse(text); } catch { return publicJson({ error: "Invalid website content." }, { status: 400 }); }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Check the website content." }), { status: 400 });
  const body = parsed.data;
  // Never write a replacement over an unreadable document. The RPC rechecks the version under lock.
  const current = await context.client.rpc("website_landing_admin", { p_actor: context.actorId });
  if (current.error || !current.data) return websiteContentFailure(current.error ?? {message:"Unavailable"});
  if (current.data.version !== body.version) return websiteContentFailure({message:"WEBSITE_STALE"});
  if (!websiteContentSchema.safeParse(current.data.published).success ||
      (body.action !== "discard" && !websiteContentSchema.safeParse(current.data.draft).success)) {
    return publicJson({error:"Content recovery required. Reload the editor before making changes."},{status:409});
  }
  const { data, error } = await context.client.rpc("website_landing_write", { p_actor: context.actorId, p_action: body.action, p_version: body.version, p_document: body.action === "save" ? body.content : null, p_reason: body.action === "publish" ? body.reason : null });
  if (error) return websiteContentFailure(error);
  let refreshPending = false;
  if (body.action === "publish") {
    for (const path of ["/", "/privacy", "/terms", "/booking-policy", "/gallery"]) {
      try { revalidatePath(path); } catch { refreshPending = true; }
    }
  }
  return publicJson({ data, refreshPending });
}
