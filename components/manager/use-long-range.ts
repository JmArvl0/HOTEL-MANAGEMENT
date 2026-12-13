"use client";

import { useEffect, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { LongRangeHorizon } from "@/lib/analytics/long-range";
import type { LongRangeOutlook } from "@/lib/analytics/long-range-data";

/** Loads the longer outlook only when someone asks for it. */
export function useLongRange(horizon: LongRangeHorizon | null, refreshKey: string | undefined) {
  const [result, setResult] = useState<{ key: string; outlook: LongRangeOutlook | null } | null>(null);
  const key = `${horizon}:${refreshKey}`;
  useEffect(() => {
    if (!horizon) return;
    const controller = new AbortController();
    async function load() {
      let outlook: LongRangeOutlook | null = null;
      try {
        const response = await fetchPublic(`/api/analytics/long-range?days=${horizon}`, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (response.ok) outlook = body?.data ?? null;
      } catch { /* The panel keeps the 7-day view and says so. */ }
      if (!controller.signal.aborted) setResult({ key, outlook });
    }
    void load();
    return () => controller.abort();
  }, [horizon, key]);

  const loading = horizon !== null && result?.key !== key;
  return { loading, outlook: horizon === null || loading ? null : result?.outlook ?? null };
}
