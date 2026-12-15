"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { HotelEvent } from "@/lib/analytics/events";

export type HotelEventList = { events: HotelEvent[]; loading: boolean; failed: boolean; reload: () => void };

export function useHotelEvents(enabled: boolean): HotelEventList {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ events: HotelEvent[]; failed: boolean } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function load() {
      let next: { events: HotelEvent[]; failed: boolean } = { events: [], failed: true };
      try {
        const response = await fetchPublic("/api/analytics/events", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (response.ok) next = { events: Array.isArray(body?.data) ? body.data : [], failed: false };
      } catch { /* The card says the list is unavailable. */ }
      if (!controller.signal.aborted) setResult(next);
    }
    void load();
    return () => controller.abort();
  }, [enabled, version]);
  const reload = useCallback(() => setVersion(current => current + 1), []);
  return { events: result?.events ?? [], loading: enabled && !result, failed: result?.failed ?? false, reload };
}
