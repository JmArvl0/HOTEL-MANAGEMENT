"use client";

import { useEffect, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";

// Never show a previous query under new filters. Ignore late results after navigation.
export function useRecords<T>(url: string, revision: number) {
  const key = revision + url;
  const [result, setResult] = useState<{ key: string; data?: T }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic(url, { cache: "no-store", signal: controller.signal });
        const { data } = await readResponse(response);
        if (!response.ok || !data) throw new Error();
        if (!controller.signal.aborted) setResult({ key, data });
      } catch {
        if (!controller.signal.aborted) setResult({ key });
      }
    }
    void load();
    return () => controller.abort();
  }, [url, key, attempt]);
  return { data: result?.key === key ? result.data : undefined, failed: result?.key === key && !result.data,
    retry: () => { setResult(undefined); setAttempt(n => n + 1); } };
}
