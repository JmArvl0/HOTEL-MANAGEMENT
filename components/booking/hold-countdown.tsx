"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import "./payment-journey.css";

/** Timers only display the deadline. Authority stays with the hold or checkout on the server. */
export function HoldCountdown({ expiresAt, recoveryUrl, checkout = false }: {
  expiresAt: string; recoveryUrl?: string; checkout?: boolean;
}) {
  const router = useRouter();
  const expired = useRef<string | null>(null);
  // The first client paint matches the server. Re-read wall time on wake instead of counting ticks.
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const ends = Date.parse(expiresAt);
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      const ms = Number.isFinite(ends) ? Math.max(0, ends - Date.now()) : 0;
      setSeconds(Math.ceil(ms / 1000));
      if (ms > 0) {
        if (!document.hidden) timer = window.setTimeout(tick, Math.min(ms, 1000));
      } else if (expired.current !== expiresAt && (recoveryUrl || checkout)) {
        expired.current = expiresAt;
        if (recoveryUrl) router.replace(recoveryUrl);
        else router.refresh();
      }
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [expiresAt, recoveryUrl, checkout, router]);
  const label = seconds == null ? "–:––" : Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const minutesLeft = Math.ceil((seconds ?? 0) / 60);
  const subject = checkout ? "Checkout" : "Room hold";
  const announcement = seconds === 0 ? subject + " expired" : minutesLeft && minutesLeft <= 5
    ? subject + " expires in " + minutesLeft + (minutesLeft === 1 ? " minute" : " minutes") : "";
  return <span className="hold-dial" data-urgent={seconds != null && seconds < 300 || undefined}>
    <svg viewBox="0 0 108 108" width="108" height="108" aria-hidden="true">
      <circle cx="54" cy="54" r="49" />
      <circle cx="54" cy="54" r="49" pathLength="100" strokeDasharray={Math.min(100, (seconds ?? 0) * 100 / (checkout ? 960 : 900)) + " 100"} />
    </svg>
    <span role="timer" aria-label={subject + " remaining"}>
      <span className="sr-only">{checkout ? "Checkout time left" : "Room held for"}</span>
      <strong>{label}</strong><small>{seconds === 0 ? "Expired" : "left"}</small>
    </span>
    <span className="sr-only" aria-live="polite">{announcement}</span>
  </span>;
}
