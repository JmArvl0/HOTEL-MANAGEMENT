"use client";

import { useEffect } from "react";

/** Repeats a refresh only while the tab is visible, and refreshes at once when the person returns to it. */
export function useVisibleRefresh(refresh: () => unknown, every = 30_000, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const run = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(run, every);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [refresh, every, enabled]);
}
