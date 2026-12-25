import { publicJson } from "@/lib/server-errors";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { getAnalyticsInputs } from "@/lib/analytics/data";
import { insightsForRole, weekPlanForRole } from "@/lib/analytics/role-insights";
import { readRecordedOccupancy } from "@/lib/analytics/evaluation-data";
import { forecastViewsFor, type ForecastView } from "@/lib/analytics/access";
import { shiftDate } from "@/lib/analytics/types";
import { supabase } from "@/lib/supabase";

/**
 * Predictive insights for the roles that hold an insights view (see
 * lib/analytics/access.ts). Forecasts are computed live from operational
 * data; persisted snapshots exist for run history and prediction-vs-actual
 * evaluation.
 *
 * Every section keeps its shape. lib/analytics/role-insights.ts leaves out what the caller may not see.
 */
const INSIGHT_VIEWS: readonly ForecastView[] = ["occupancy", "housekeeping", "inventory", "maintenance"];

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  const role = session.user.role;
  const views = forecastViewsFor(role);
  if (!views.some(view => INSIGHT_VIEWS.includes(view))) {
    return publicJson({ error: "Analytics access required." }, { status: 403 });
  }
  try {
    const input = await getAnalyticsInputs();
    const insights = await insightsForRole(role, input);
    const { generatedAt, today, occupancy, housekeeping, inventory, maintenance } = insights;
    const plan = await weekPlanForRole(role, input, insights);
    const isManagement = role === "manager" || role === "owner";

    // Last persisted snapshot time (run history is written by the cron / manual refresh).
    let lastSnapshotAt: string | null = null;
    let snapshotCount = 0;
    let snapshotUnavailable = false;
    if (supabase) {
      const { data, error } = await supabase.from("analytics_model_runs").select("generated_at").eq("status", "completed").order("generated_at", { ascending: false }).limit(100);
      snapshotUnavailable = Boolean(error);
      snapshotCount = data?.length ?? 0;
      lastSnapshotAt = data?.[0]?.generated_at ?? null;
    }

    if (!isManagement) {
      return publicJson({
        data: {
          generatedAt,
          lastSnapshotAt,
          snapshotCount,
          views,
          plan,
          occupancy,
          housekeeping,
          inventory,
          maintenance,
        }
      });
    }

    // Closed-night evidence is optional. Its absence must not hide the live outlook.
    const history = await readRecordedOccupancy(shiftDate(today, -14), shiftDate(today, -1))
      .catch(() => null);
    return publicJson({
      data: {
        generatedAt,
        lastSnapshotAt,
        snapshotCount,
        snapshotUnavailable,
        views,
        plan,
        occupancy: {
          historyUnavailable: history === null,
          ...occupancy,
          history: Array.from({ length: 14 }, (_, index) => {
            const date = shiftDate(today, index - 14);
            return { date, percent: history?.get(date)?.percent ?? null };
          })
        },
        housekeeping,
        inventory,
        maintenance,
        databaseMode: supabase ? "supabase" : "demo"
      }
    });
  } catch {
    return publicJson({ error: "Unable to load predictions." }, { status: 500 });
  }
}
