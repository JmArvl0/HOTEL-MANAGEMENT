"use client";
import { usePasswordChecks } from "@/components/auth/password-checks";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, KeyRound, Mail } from "lucide-react";

const titles = {
  email: "Forgot password?",
  code: "Enter your verification code",
  password: "Choose a new password",
  done: "Password saved",
  sent: "Check your email",
};

export function ForgotPasswordForm({ loginHref }: { loginHref: string }) {
  const [confirmationError, setConfirmationError] = useState("");
  const checks = usePasswordChecks(confirmationError);
  const [step, setStep] = useState<keyof typeof titles>("email");
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState("");
  const [masked, setMasked] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic("/api/password-reset/request", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      const body = await readResponse(response).catch(() => null);
      if (!response.ok) {
        setError(userMessage(body?.error, "Unable to start the reset. Please try again."));
        return;
      }
      setMasked(typeof body?.masked === "string" ? body.masked : "");
      if (!body?.challengeId) {
        setError("Could not start the reset. Please try again.");
        return;
      }
      setChallengeId(body.challengeId);
      setStep("code");
    } catch { setError("Could not confirm the request. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic("/api/password-reset/verify", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challengeId, code }),
      });
      const body = await readResponse(response).catch(() => null);
      if (!response.ok) {
        setError(userMessage(body?.error, "Verification failed. Please try again."));
        return;
      }
      setCode("");
      setStep(body?.next === "password" ? "password" : "sent");
    } catch { setError("Could not verify the code. Please request another code."); }
    finally { setBusy(false); }
  }

  function restart() {
    checks.reset();
    setConfirmationError("");
    setStep("email");
    setCode("");
    setChallengeId("");
    setShow(false);
    setError("");
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    const confirmPassword = String(fields.get("confirmPassword") ?? "");
    if (password !== confirmPassword) {
      setConfirmationError("Please enter the same password in both fields.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic("/api/password-reset/complete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId, password, confirmPassword }),
      });
      const body = await readResponse(response).catch(() => null);
      if (response.status === 409) {
        restart();
        setError("Your reset session expired. Request a new code to continue.");
        return;
      }
      if (!response.ok || body?.ok !== true) {
        setError(userMessage(body?.error, "Could not save your password. Please try again."));
        return;
      }
      setStep("done");
    } catch {
      setError("Could not confirm the password change. Try signing in before requesting another code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
        <div className="haven-vault__head">
          <h1 aria-live="polite">{titles[step]}</h1>
        </div>
        {step === "email" && (
          <>
            <p className="haven-vault__recovery-copy">Enter the email you used to book or sign up. We’ll send a six-digit code if it matches an account.</p>
            <form onSubmit={requestCode}>
              <label className="haven-vault__field"><span><Mail size={12} aria-hidden="true" /> Account email</span><input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="you@haven.com" /></label>
              {error && <p className="haven-vault__error" role="alert">{error}</p>}
              <button className="haven-vault__submit" disabled={busy} aria-busy={busy}>{busy ? "Sending code…" : "Send verification code"} <ArrowRight size={15} aria-hidden="true" /></button>
            </form>
          </>
        )}
        {step === "code" && (
          <>
            <p className="haven-vault__recovery-copy">If your account matches, a 6-digit code is on its way to {masked || "your email"}.</p>
            <form onSubmit={verifyCode}>
              <label className="haven-vault__field">Verification code<input className="haven-vault__otp" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>
              {error && <p className="haven-vault__error" role="alert">{error}</p>}
              <button className="haven-vault__submit" disabled={busy || code.length !== 6} aria-busy={busy}>{busy ? "Verifying…" : "Verify code"} <ArrowRight size={15} aria-hidden="true" /></button>
            </form>
            <p className="haven-vault__recovery-copy">Didn&apos;t get a code? <button type="button" className="haven-vault__link" onClick={restart} disabled={busy}>Request a new code or change email</button></p>
          </>
        )}
        {step === "password" && (
          <>
            <p className="haven-vault__recovery-copy">Email verified. You have 10 minutes to finish.</p>
            <form onSubmit={savePassword} onChange={() => { setConfirmationError(""); setError(""); }}>
              <div className="haven-vault__field">
                <label htmlFor="reset-password">
                  <span><KeyRound size={12} aria-hidden="true" /> New password</span>
                  <input id="reset-password" name="password" type={show ? "text" : "password"} autoComplete="new-password" {...checks.input} required />
                </label>
                <button type="button" className="haven-vault__eye" aria-label={show ? "Hide passwords" : "Show passwords"}
                  aria-pressed={show} onClick={() => setShow(!show)}>
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <div className="password-confirmation">
                <label className="haven-vault__field">
                  <span>Confirm new password</span>
                  <input name="confirmPassword" type={show ? "text" : "password"} autoComplete="new-password" {...checks.confirmInput} required />
                </label>
                {checks.matchFeedback}
              </div>
              {checks.requirements}
              {error && <p className="haven-vault__error" role="alert">{error}</p>}
              <button className="haven-vault__submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save password"} <ArrowRight size={15} aria-hidden="true" /></button>
            </form>
            <button type="button" className="haven-vault__link" onClick={restart} disabled={busy}>Request a new code</button>
          </>
        )}
        {step === "done" && (
          <>
            <p role="status" className="haven-vault__recovery-copy">Your password has been saved. Sign in with your new password to continue.</p>
            <Link href={loginHref} scroll={false} className="haven-vault__submit">Sign in <ArrowRight size={15} aria-hidden="true" /></Link>
          </>
        )}
        {step === "sent" && (
          <>
            <p className="haven-vault__recovery-copy" role="status"><KeyRound size={15} aria-hidden="true" /> If {masked || "that email"} holds a HAVEN account, a one-time reset link is on its way. The link expires after one hour and works once.</p>
            <Link href={loginHref} scroll={false} className="haven-vault__submit">Back to sign in <ArrowRight size={15} aria-hidden="true" /></Link>
          </>
        )}
    </>
  );
}
