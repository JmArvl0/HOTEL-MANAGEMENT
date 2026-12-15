"use client";

import { useEffect } from "react";

/** Cancel the previous read when its parameters change or its panel closes. */
export function useInitialLoad(load: (signal: AbortSignal) => Promise<void>) {
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
}
