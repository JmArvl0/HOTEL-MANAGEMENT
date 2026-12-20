import { z } from "zod";
import { publicJson } from "@/lib/server-errors";
import { reportError } from "@/lib/monitoring";

const schema = z.object({
  message: z.string().max(2000),
  name: z.string().max(100).optional(),
  digest: z.string().max(100).optional(),
  path: z.string().max(500).optional(),
}).strict();

/** Browser error boundaries report here. Same-origin only (see proxy.ts); body is size-capped. */
export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  if (raw.length > 4000) return publicJson({ error: "Report too large." }, { status: 413 });
  let body: unknown = null;
  try { body = JSON.parse(raw); } catch { body = null; }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return publicJson({ error: "Invalid error report." }, { status: 400 });
  await reportError({ source: "browser", ...parsed.data });
  return new Response(null, { status: 204 });
}
