import { supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * Uptime check (Task 35): public, no data returned. 200 when the app answers and
 * the database responds within 4 seconds, 503 otherwise. Polled by
 * .github/workflows/uptime.yml or any external uptime service.
 */
export async function GET() {
  const started = Date.now();
  let database: "ok" | "unreachable" | "not_configured" = "not_configured";
  if (supabase) {
    try {
      const { error } = await supabase.from("room_types").select("id", { head: true, count: "exact" }).limit(1).abortSignal(AbortSignal.timeout(4000));
      database = error ? "unreachable" : "ok";
    } catch {
      database = "unreachable";
    }
  }
  const ok = database === "ok";
  return Response.json({ status: ok ? "ok" : "degraded", database, checkedAt: new Date().toISOString(), ms: Date.now() - started },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
