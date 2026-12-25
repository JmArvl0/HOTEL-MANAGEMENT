"use client";
import { useKeyCard } from "@/components/auth/key-card";
import { NewPasswordFields, type NewPasswordError } from "@/components/auth/new-password-fields";
import { EmailCodeStep, type EmailCode } from "@/components/booking/email-code-step";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Mail } from "lucide-react";

const post = (step: "request" | "verify" | "complete", body: object) =>
  fetchPublic(`/api/password-reset/${step}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function ForgotPasswordForm({ loginHref }: { loginHref: string }) {
  const [passwordError, setPasswordError] = useState<NewPasswordError>(null);
  const [step, setStep] = useState<"email" | "code" | "password" | "done" | "sent">("email");
  const [email, setEmail] = useState("");
  /** `email` in here is the masked address the server sent back. */
  const [code, setCode] = useState<EmailCode | null>(null);
  const [digits, setDigits] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useKeyCard({
    email, digits: step === "code" ? digits : undefined,
    status: step === "done" ? "open" : error || passwordError ? "error" : undefined,
  });

  /** Resolves to a problem, or to nothing once the code step can open. */
  async function sendCode() {
    try {
      const response = await post("request", { email });
      const body = await readResponse(response).catch(() => null);
      if (!response.ok) return userMessage(body?.error, "Unable to start the reset. Please try again.");
      if (!body?.challengeId) return "Could not start the reset. Please try again.";
      setCode({ email: body.masked, challengeId: body.challengeId, expiresAt: body.expiresAt, resendAvailableAt: body.resendAvailableAt });
      setStep("code");
    } catch { return "Could not confirm the request. Check your connection and try again."; }
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setError(await sendCode() ?? "");
    setBusy(false);
  }

  async function checkCode(value: string) {
    try {
      const response = await post("verify", { challengeId: code!.challengeId, code: value });
      const body = await readResponse(response).catch(() => null);
      if (!response.ok) return userMessage(body?.error, "Verification failed. Please try again.");
      setStep(body?.next === "password" ? "password" : "sent");
    } catch { return "Could not verify the code. Please request another code."; }
  }

  async function verifyCode(value: string) {
    setError("");
    const problem = await checkCode(value);
    setError(problem ?? "");
    return problem;
  }

  function restart() {
    setPasswordError(null);
    setStep("email");
    setCode(null);
    setDigits(0);
    setError("");
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    const confirmPassword = String(fields.get("confirmPassword") ?? "");
    if (password !== confirmPassword) {
      setPasswordError({ field: "confirmPassword", message: "Please enter the same password in both fields." });
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await post("complete", { challengeId: code!.challengeId, password, confirmPassword });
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
      setError("Could not confirm the password change. Try logging in before requesting another code.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "code" && code) {
    return (
      <EmailCodeStep code={code} card={false} title="Enter your code" focusCode
        intro={<>If your account matches, a 6-digit code is on its way to <strong>{code.email}</strong>.</>}
        confirmLabel="Verify code" confirmingLabel="Verifying…" backLabel="Use another email"
        onValueChange={(value) => { setDigits(value.length); setError(""); }}
        onConfirm={verifyCode} onResend={sendCode} onBack={restart} />
    );
  }

  const alert = error && <p className="haven-vault__error" role="alert">{error}</p>;
  if (step === "password") {
    return (
      <>
        <div className="haven-vault__head">
          <h1>Choose a new password</h1>
          <p>Your email is verified. You have 10 minutes to finish.</p>
        </div>
        <form onSubmit={savePassword}>
          <NewPasswordFields error={passwordError} onEdit={() => { setPasswordError(null); setError(""); }} />
          {alert}
          <button className="haven-vault__submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save password"} <ArrowRight size={18} aria-hidden="true" /></button>
        </form>
        <button type="button" className="haven-vault__link" onClick={restart} disabled={busy}>Start again</button>
      </>
    );
  }

  if (step === "done" || step === "sent") {
    const saved = step === "done";
    return (
      <>
        <div className="haven-vault__head" role="status">
          <span className="haven-vault__done" aria-hidden="true">{saved ? <Check size={26} /> : <Mail size={24} />}</span>
          <h1>{saved ? "Password saved" : "Check your email"}</h1>
          <p>{saved ? "Log in with your new password to continue."
            : <>If <strong>{code?.email}</strong> matches an account, a one-time reset link is on its way. It works once and expires after 1 hour.</>}</p>
        </div>
        <Link href={loginHref} scroll={false} className="haven-vault__submit">{saved ? "Log in" : "Back to log in"} <ArrowRight size={18} aria-hidden="true" /></Link>
      </>
    );
  }

  return (
    <>
      <Link href={loginHref} scroll={false} className="haven-vault__back"><ArrowLeft size={18} aria-hidden="true" /> Back</Link>
      <div className="haven-vault__head">
        <h1>Forgot your password?</h1>
        <p>Enter the email on your account and we’ll send a 6-digit code.</p>
      </div>
      <form onSubmit={requestCode}>
        <div className="haven-vault__field">
          <label htmlFor="reset-email">Account email</label>
          <input id="reset-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} autoComplete="email" placeholder="name@example.com" />
        </div>
        {alert}
        <button className="haven-vault__submit" disabled={busy} aria-busy={busy}>{busy ? "Sending code…" : "Send code"} <ArrowRight size={18} aria-hidden="true" /></button>
      </form>
    </>
  );
}
