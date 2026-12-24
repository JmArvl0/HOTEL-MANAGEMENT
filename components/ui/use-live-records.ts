"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AI_SAVED_EVENT, fetchPublic, readResponse } from "@/lib/client-errors";

/** Keeps one list fresh while a screen stays open. A failed refresh keeps the last good rows and says so. */
export function useLiveRecords<T>(url: string, every = 30_000) {
  const [state, setState] = useState<{ data?: T; failed: boolean }>({ failed: false });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const response = await fetchPublic(url, { cache: "no-store" });
      const { data } = await readResponse(response);
      if (!response.ok || !data) throw new Error("Records unavailable");
      if (mine === turn.current) setState({ data, failed: false });
    } catch { if (mine === turn.current) setState(previous => ({ ...previous, failed: true })); }
  }, [url]);
  useEffect(() => {
    const refresh = () => void reload();
    refresh();
    const timer = window.setInterval(refresh, every);
    window.addEventListener("online", refresh);
    window.addEventListener(AI_SAVED_EVENT, refresh);
    return () => { turn.current++; window.clearInterval(timer); window.removeEventListener("online", refresh); window.removeEventListener(AI_SAVED_EVENT, refresh); };
  }, [reload, every]);
  return { ...state, reload };
}
