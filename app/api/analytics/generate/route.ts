import { publicJson } from "@/lib/server-errors";
import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/authorization";
import { generateAndPersistInsights, generationCoolingDown, generateInsights, markDemoGeneration, GENERATION_COOLDOWN_MS } from "@/lib/analytics/runner";
import { saveBacktest } from "@/lib/analytics/backtest-data";
import { supabase } from "@/lib/supabase";
import { canRefreshForecasts } from "@/lib/analytics/access";

// The accuracy check reads up to two years of bookings after the forecast is saved.
export const maxDuration = 60;

/**
 * Analytics snapshot generation. Two authorized entry paths:
 *   1. Vercel's daily cron (18:35 UTC ≈ 02:35 Manila) with `Authorization: Bearer $CRON_SECRET`.
 *   2. A Manager session pressing [Refresh predictions] (see lib/analytics/access.ts).
 * Both respect the same cooldown so the cron and manual refreshes cannot stampede.
 */

async function authorizationError(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret && request.headers.get("authorization") === `Bearer ${secret}`) return;
  if (request.method === "GET") return publicJson({ error: "Scheduled job authorization required." }, { status: 401 });
  const result = await requirePermission(role => canRefreshForecasts(role), "Only a Manager can refresh forecasts.");
  return result.error;
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}

async function run(request: NextRequest) {
  const denied = await authorizationError(request);
  if (denied) return denied;
  try {
    if (await generationCoolingDown()) {
      return publicJson({ error: `Predictions were generated recently. Try again within the hour (cooldown ${Math.round(GENERATION_COOLDOWN_MS / 60000)} minutes).` }, { status: 429 });
    }
    if (supabase) {
      const result = await generateAndPersistInsights();
      // The forecast is already saved. Its accuracy check may fail without failing the job.
      const backtestSaved = await saveBacktest().then(() => true, () => {
        console.error("[analytics] forecast accuracy check was not saved");
        return false;
      });
      return publicJson({ data: { generatedAt: result.generatedAt, persisted: true, backtestSaved, occupancyDays: result.occupancy.days.length, inventoryShortages: result.inventory.shortageCount, maintenanceElevated: result.maintenance.elevatedCount } });
    }
    const demo = await generateInsights();
    markDemoGeneration();
    return publicJson({ data: { generatedAt: demo.generatedAt, persisted: false, occupancyDays: demo.occupancy.days.length, inventoryShortages: demo.inventory.shortageCount, maintenanceElevated: demo.maintenance.elevatedCount, note: "Demo mode: forecasts computed in-memory; snapshots require a database." } });
  } catch (error) {
    if (error instanceof Error && error.message === "ANALYTICS_COOLDOWN")
      return publicJson({ error: "Predictions were generated recently. Try again within the hour." }, { status: 429 });
    return publicJson({ error: "Unable to generate predictions." }, { status: 500 });
  }
}
