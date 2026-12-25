import { useEffect, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";

type Loaded<T> = { key: string; data: T | null };

/** Reads after a short pause in typing. A failed read is null, never an empty answer. An older answer whose key starts with `keep` stays while a new one loads. */
export function useLookup<T>(key: string, load: (signal: AbortSignal) => Promise<T>, keep?: string): T | null | undefined {
  const [loaded, setLoaded] = useState<Loaded<T>>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      let data: T | null = null;
      try { data = await load(controller.signal); } catch { /* shown as "could not be checked" */ }
      if (!controller.signal.aborted) setLoaded({ key, data });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
    // `load` only uses what is in the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key && loaded && (loaded.key === key || (keep && loaded.key.startsWith(keep))) ? loaded.data : undefined;
}

export async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetchPublic(url, { signal, cache: "no-store" }), body = await readResponse(response);
  if (!response.ok) throw new Error("Not read.");
  return body.data as T;
}

/** What `GET /api/front-desk/booking-room` says about one room and these dates. */
export type RoomCheck = { roomType: string | null; problem: string | null; others: string[] };
export const checkRoom = (room: string, checkIn: string, checkOut: string, signal: AbortSignal) =>
  read<RoomCheck>(`/api/front-desk/booking-room?${new URLSearchParams({ room, checkIn, checkOut })}`, signal);
