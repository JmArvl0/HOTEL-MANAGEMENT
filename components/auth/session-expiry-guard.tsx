"use client";

import { useHydrated } from "@/hooks/use-hydrated";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { signOut } from "next-auth/react";
import { Clock3, LockKeyhole, LogIn } from "lucide-react";

const STATUS_SYNC_MS = 60_000;
const ACTIVITY_THROTTLE_MS = 60_000;

/** Staff see the time left only when it is this short. */
const WARN_MS = 5 * 60_000;

export function formatSessionCountdown(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

const deadlineFromBody = (body: unknown) => {
  if (!body || typeof body !== "object") return null;
  const data = (body as { data?: { expiresAt?: unknown } }).data;
  return typeof data?.expiresAt === "string" && Number.isFinite(Date.parse(data.expiresAt)) ? data.expiresAt : null;
};

export function SessionExpiryGuard({ expiresAt, showWarning = true }: { expiresAt?: string | null; showWarning?: boolean }) {
  const [deadline, setDeadline] = useState(expiresAt ?? null);
  const hydrated = useHydrated();
  const [now, setNow] = useState(Date.now);
  // Cookie-policy toggle owns the session policy: OFF suspends the countdown.
  // Null = unknown (fail open — keep counting rather than hide a live expiry).
  const [cookieOn, setCookieOn] = useState<boolean | null>(null);
  const [stay, setStay] = useState<"idle" | "saving" | "failed" | "limit">("idle");
  const signInRef = useRef<HTMLButtonElement>(null);
  const lastActivitySentAt = useRef(0);
  const remaining = deadline && hydrated ? Date.parse(deadline) - now : null;
  const expired = remaining !== null && remaining <= 0;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let live = true;
    fetchPublic("/api/security-policy/public", { cache: "no-store" })
      .then((response) => (response.ok ? readResponse(response) : null))
      .then((body) => { if (live) setCookieOn(body?.data?.cookieEnabled !== false); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const response = await fetchPublic("/api/auth/session-status", { cache: "no-store" });
        if (!active) return;
        if (response.status === 401) { setDeadline(new Date(0).toISOString()); return; }
        const next = deadlineFromBody(await readResponse(response).catch(() => null));
        if (next) setDeadline(next);
      } catch { /* A network failure never invents a new deadline. */ }
    };
    const timer = window.setInterval(sync, STATUS_SYNC_MS);
    const onVisibility = () => { if (document.visibilityState === "visible") void sync(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  useEffect(() => {
    let active = true;
    const reportActivity = async () => {
      const occurredAt = Date.now();
      if (expired || occurredAt - lastActivitySentAt.current < ACTIVITY_THROTTLE_MS) return;
      lastActivitySentAt.current = occurredAt;
      try {
        const response = await fetchPublic("/api/auth/session-status", { method: "POST" });
        if (!active) return;
        if (response.status === 401) { setDeadline(new Date(0).toISOString()); return; }
        const next = deadlineFromBody(await readResponse(response).catch(() => null));
        if (next) setDeadline(next);
      } catch { /* Keep the last server-provided deadline when offline. */ }
    };
    const onPointer = () => { void reportActivity(); };
    const onKey = (event: KeyboardEvent) => { if (!event.metaKey && !event.ctrlKey && !event.altKey) void reportActivity(); };
    document.addEventListener("pointerdown", onPointer, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => { active = false; document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [expired]);

  useEffect(() => {
    if (!expired) return;
    const previousOverflow = document.body.style.overflow;
    const keepFocusInDialog = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      event.preventDefault();
      signInRef.current?.focus();
    };
    document.body.style.overflow = "hidden";
    signInRef.current?.focus();
    document.addEventListener("keydown", keepFocusInDialog);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keepFocusInDialog);
    };
  }, [expired]);

  // The button always asks the server, even right after other activity, so a failed try can be repeated.
  const staySignedIn = async () => {
    setStay("saving");
    try {
      const response = await fetchPublic("/api/auth/session-status", { method: "POST" });
      if (response.status === 401) { setDeadline(new Date(0).toISOString()); return; }
      const next = response.ok ? deadlineFromBody(await readResponse(response)) : null;
      if (!next) { setStay("failed"); return; }
      setDeadline(next);
      // Every sign-in also has a longest total time. Staying active cannot move that one.
      setStay(Date.parse(next) - Date.now() <= WARN_MS ? "limit" : "idle");
    } catch { setStay("failed"); }
  };

  if (!deadline || remaining === null || cookieOn === false) return null;
  const minutes = Math.ceil(remaining / 60_000);
  return <>
    {showWarning && !expired && remaining <= WARN_MS && <div className="session-warning">
      <Clock3 size={18} aria-hidden="true" />
      <p>
        <span className="sr-only" role="status">You will be signed out in {minutes} {minutes === 1 ? "minute" : "minutes"}.</span>
        <span aria-hidden="true">You will be signed out in <b>{formatSessionCountdown(remaining)}</b></span>
        {stay === "failed" && <small role="alert">That did not work. Check your connection and try again.</small>}
        {stay === "limit" && <small role="alert">This sign-in has reached its time limit. Save your work, then sign in again.</small>}
      </p>
      {stay !== "limit" && <button type="button" className="btn btn-soft" disabled={stay === "saving"} onClick={() => void staySignedIn()}>{stay === "saving" ? "Saving…" : "Stay signed in"}</button>}
    </div>}
    {expired ? createPortal(
      <div className="session-expired-backdrop">
        <section className="session-expired-dialog" role="alertdialog" aria-modal="true" aria-labelledby="session-expired-title" aria-describedby="session-expired-description">
          <span className="session-expired-icon"><LockKeyhole aria-hidden="true" /></span>
          <h2 id="session-expired-title">Welcome back</h2>
          <p id="session-expired-description">You were signed out to keep your account safe. Sign in and you&apos;ll return to this page.</p>
          <button ref={signInRef} type="button" className="btn btn-accent" onClick={() => void signOut({
            callbackUrl: "/login?callbackUrl=" + encodeURIComponent(window.location.pathname + window.location.search),
          })}>
            <LogIn size={16} aria-hidden="true" /> Sign in again
          </button>
        </section>
      </div>, document.body) : null}
  </>;
}
