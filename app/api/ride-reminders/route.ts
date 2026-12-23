import { cronSecretMatches } from "@/lib/cron-auth";
import { runRideReminders } from "@/lib/ride-notices";
import { logServerError, publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

export const runtime = "nodejs";

/** Called every few minutes by a scheduler with CRON_SECRET. Repeated runs never send a notice twice. */
export async function GET(request: Request) {
  if (!cronSecretMatches(request)) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  try { return publicJson({ data: await runRideReminders(supabase) }); }
  catch (error) {
    logServerError("ride reminder pass failed", error);
    return publicJson({ error: "Unable to run ride reminders." }, { status: 500 });
  }
}
