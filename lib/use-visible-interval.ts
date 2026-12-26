import { useEffect, useRef } from "react";

// Runs `task` every `ms` while the page is visible, and once more when a hidden tab comes back.
// A staff screen left in a background tab then stops reloading dashboard data, so it costs no
// database reads until someone looks at it again.
export function useVisibleInterval(task: () => void, ms: number, enabled = true) {
  const latest = useRef(task);
  useEffect(() => {
    latest.current = task;
  });
  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      if (!document.hidden) latest.current();
    };
    const timer = window.setInterval(run, ms);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [ms, enabled]);
}
