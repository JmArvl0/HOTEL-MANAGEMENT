"use client";

import { useEffect, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";

/** Recheck only a failed server read. Empty published collections are authoritative. */
export function usePublicRecovery<T>(initial: T, failed: boolean, url: string, valid: (value: unknown) => value is T) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; data: T | null } | null>(null);
  const recovery = failed && result?.attempt === attempt ? result : null;

  useEffect(() => {
    if (!failed) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    let active = true;
    async function reload() {
      let data: T | null = null;
      try {
        const response = await fetchPublic(url, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (response.ok && valid(body.data)) data = body.data;
      } catch {
        // Leave the manual retry available for transport and parsing failures.
      } finally {
        window.clearTimeout(timeout);
        if (active) setResult({ attempt, data });
      }
    }
    // Let a discarded hydration mount clean up before starting a request.
    queueMicrotask(() => { if (active) void reload(); });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [failed, attempt, url, valid]);

  return {
    content: recovery?.data ?? initial,
    retrying: failed && !recovery,
    unavailable: recovery?.data === null,
    retry: () => setAttempt(value => value + 1),
  };
}
