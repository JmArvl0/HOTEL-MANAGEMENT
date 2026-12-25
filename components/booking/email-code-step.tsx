"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

export type EmailCode = { email: string; challengeId: string; expiresAt: string; resendAvailableAt: string };

const remaining = (until: string, now: number) => {
  const seconds = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/** Both callbacks resolve to a guest-facing problem, or to nothing when they worked. */
export function EmailCodeStep({ code, onConfirm, onResend, onBack, card = true, intro, confirmLabel = "Confirm and hold room", confirmingLabel = "Holding your room…", backLabel = "Change my details", title = "Check your email.", focusCode = false, onValueChange }: {
  card?: boolean; intro?: ReactNode; confirmLabel?: string; confirmingLabel?: string; backLabel?: string; title?: string;
  /** Start in the code box instead of on the heading. */
  focusCode?: boolean; onValueChange?: (value: string) => void;
  code: Omit<EmailCode, "challengeId">; onConfirm: (value: string) => Promise<string | undefined>; onResend: () => Promise<string | undefined>; onBack: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"confirm" | "resend">();
  const [now, setNow] = useState(() => Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    (focusCode ? input : heading).current?.focus();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [focusCode]);

  function change(next: string) { setValue(next); onValueChange?.(next); }

  async function run(kind: "confirm" | "resend", action: () => Promise<string | undefined>) {
    if (busy) return;
    setBusy(kind); setError(""); setNotice("");
    const problem = await action();
    setBusy(undefined); setNow(Date.now());
    if (problem) setError(problem);
    else if (kind === "resend") { change(""); setNotice("New code sent. Use the latest email."); }
    if (problem || kind === "resend") input.current?.focus();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(value)) { setError("Enter the 6-digit code."); input.current?.focus(); return; }
    void run("confirm", () => onConfirm(value));
  }

  const expired = Date.parse(code.expiresAt) <= now;
  const canResend = Date.parse(code.resendAvailableAt) <= now;
  return <form className={`${card ? "booking-form-card " : ""}booking-email-code`} onSubmit={submit} noValidate>
    <h1 ref={heading} tabIndex={-1}>{title}</h1>
    <p>{intro ?? <>We sent a 6-digit code to <strong>{code.email}</strong>. Your room isn’t held until you enter it.</>}</p>
    <label htmlFor="booking-email-code">6-digit code</label>
    <input ref={input} id="booking-email-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" required
      value={value} onChange={event => change(event.target.value.replace(/\D/g, "").slice(0, 6))}
      aria-invalid={Boolean(error) || undefined} aria-describedby={`${error ? "booking-email-code-error " : ""}booking-email-code-expiry`} />
    {error && <small className="form-field-error" role="alert" id="booking-email-code-error">{error}</small>}
    <p className="booking-email-code-note" id="booking-email-code-expiry">{expired ? "This code can’t be used anymore. Send a new one." : `Code expires in ${remaining(code.expiresAt, now)}. Not there? Check your spam folder.`}</p>
    <p className="booking-email-code-note" role="status">{notice}</p>
    <button className="btn btn-accent" disabled={Boolean(busy) || expired}>{busy === "confirm" ? confirmingLabel : confirmLabel}<ArrowRight size={17} aria-hidden="true" /></button>
    <div className="booking-email-code-actions">
      <button type="button" className="btn btn-soft" disabled={Boolean(busy) || !canResend} onClick={() => void run("resend", onResend)}>
        {busy === "resend" ? "Sending…" : canResend ? "Send a new code" : `Send a new code in ${remaining(code.resendAvailableAt, now)}`}
      </button>
      <button type="button" className="btn btn-soft" disabled={Boolean(busy)} onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />{backLabel}</button>
    </div>
  </form>;
}
