"use client";

import { useInitialLoad } from "@/hooks/use-initial-load";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RackAssignment, RackReservation, RackRoom } from "@/lib/room-rack";

export interface RackSnapshot {
  /** Local time of the last successful response, including background refreshes. */
  fetchedAt?: number;
  from: string;
  days: number;
  rooms: RackRoom[];
  reservations: RackReservation[];
  assignments?: RackAssignment[];
  /** Rooms Maintenance has blocked (active blocking diagnosis) — shown as out of service. */
  blockedRoomIds?: string[];
}

const todayManila = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());

/**
 * Rack data hook: fetches GET /api/rack for the selected window
 * and refreshes on the workspace 30s cadence. All writes happen in the
 * panel through the existing assign / check-in / prioritize routes.
 */
export function useFrontOfficeRack(enabled = true, initialWindow?: { from: string; days: number }) {
  const [from, setFrom] = useState(() => initialWindow?.from ?? todayManila());
  // Free window length 1–14 days (the /api/rack cap); the range control
  // derives it from the picked end date.
  const [days, setDaysState] = useState(initialWindow?.days ?? 7);
  const setDays = useCallback((value: number) => {
    setDaysState(Math.min(14, Math.max(1, Math.floor(value) || 1)));
  }, []);
  const [snapshot, setSnapshot] = useState<RackSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (quiet = false, signal?: AbortSignal) => {
      if (!enabled) return;
      if (!quiet) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await fetchPublic(`/api/rack?from=${from}&days=${days}`, { cache: "no-store", signal });
        const body = (await readResponse(res)) as { data?: RackSnapshot; error?: string };
        if (signal?.aborted) return;
        if (!res.ok || !body.data) throw new Error(body.error ?? "Unable to load the room rack.");
        setSnapshot({ ...body.data, fetchedAt: Date.now() });
        setError("");
      } catch (cause) {
        if (!signal?.aborted) setError(userMessage(cause, "Unable to load the room rack."));
      } finally {
        if (!quiet && !signal?.aborted) setLoading(false);
      }
    },
    [from, days, enabled]
  );

  useInitialLoad(useCallback((signal) => load(false, signal), [load]));
  // A newer background refresh, another window or closing the page cancels the one still running.
  const background = useRef<AbortController | null>(null);
  useVisibleRefresh(useCallback(() => {
    background.current?.abort();
    background.current = new AbortController();
    return load(true, background.current.signal);
  }, [load]), 30_000, enabled);
  useEffect(() => () => background.current?.abort(), [load]);

  const shift = useCallback(
    (delta: number) => {
      const base = Date.parse(`${from}T00:00:00Z`);
      setFrom(new Date(base + delta * 86_400_000).toISOString().slice(0, 10));
    },
    [from]
  );

  return useMemo(
    () => ({ from, days, setDays, setFrom, shift, goToday: () => setFrom(todayManila()), snapshot, loading, error, reload: load }),
    [from, days, setDays, shift, snapshot, loading, error, load]
  );
}
