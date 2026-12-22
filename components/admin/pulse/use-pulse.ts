"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { SystemHealth } from "@/lib/system-health";

export function usePulse(active: boolean) {
  const [snapshot, setSnapshot] = useState<SystemHealth>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const check = useCallback(async (manual = false) => {
    if (!active || (!manual && (pending.current || document.hidden))) return false;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    const timeout = window.setTimeout(() => request.abort(), 20000);
    setBusy(true);
    try {
      const response = await fetchPublic("/api/admin/data?section=system", { cache: "no-store", signal: request.signal });
      const { data } = await readResponse(response);
      if (!response.ok || !data?.db?.checkedAt || !data.migrations || !data.activity) throw new Error();
      if (pending.current !== request) return false;
      setSnapshot(data);
      setFailed(false);
      return true;
    } catch {
      if (pending.current === request) setFailed(true);
      return false;
    } finally {
      clearTimeout(timeout);
      if (pending.current === request) { pending.current = null; setBusy(false); }
    }
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const refresh = () => { void check(); };
    const start = window.setTimeout(refresh, 0);
    const interval = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(start);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      pending.current?.abort();
      pending.current = null;
    };
  }, [active, check]);
  return { snapshot, failed, busy, check };
}
