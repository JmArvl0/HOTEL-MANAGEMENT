"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { FormEvent, useEffect, useRef, useState } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, KeyRound, Mail } from "lucide-react";
import { authDestination } from "@/lib/auth-destination";
import { confirmLoginCode, requestLoginCode, spentCode } from "@/components/auth/guest-login-code";
import { useKeyCard } from "@/components/auth/key-card";
import { EmailCodeStep, type EmailCode } from "@/components/booking/email-code-step";

export default function LoginForm({
  callbackUrl = "/manager_dashboard",
  booking = false,
  notice,
}: {
  callbackUrl?: string;
  booking?: boolean;
  notice?: string;
}) {
  const router = useRouter();
  const [view, setView] = useState<"password" | "code">("password");
  const [emailCode, setEmailCode] = useState<EmailCode | null>(null);
  const [digits, setDigits] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [rememberOffered, setRememberOffered] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [opened, setOpened] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  useKeyCard({ email, digits: emailCode ? digits : undefined, status: opened ? "open" : error ? "error" : undefined });

  useEffect(() => {
    let live = true;
    fetchPublic("/api/security-policy/public", { cache: "no-store" })
      .then((response) => (response.ok ? readResponse(response) : null))
      .then((body) => {
        if (live) setRememberOffered(body?.data?.cookieEnabled !== false);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  function enter() {
    setOpened(true);
    router.push(authDestination(callbackUrl));
    router.refresh();
  }

  function fail(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const result = await signIn("credentials", { email, password, remember: rememberOffered && remember ? "1" : "0", callbackUrl, redirect: false });
      if (result?.error) {
        fail("That email or password doesn’t match our records.");
        return;
      }
      // Password accepted but OTP pending: the session is still unauthenticated.
      const fresh = await getSession();
      if (fresh?.user.otpPending) {
        router.push(`/verify?callbackUrl=${encodeURIComponent(callbackUrl)}`);
        router.refresh();
        return;
      }
      enter();
    } catch {
      fail("Could not connect to Haven. Try logging in again.");
    } finally { setLoading(false); }
  }

  function show(next: "code" | "password") {
    setView(next);
    setError("");
    requestAnimationFrame(() => document.getElementById("haven-email")?.focus());
  }

  async function sendCode() {
    const result = await requestLoginCode(email);
    if (result.error !== undefined) return result.error;
    setEmailCode(result.code);
  }

  async function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    const valid = event.currentTarget.checkValidity();
    const problem = valid ? await sendCode() : "Please enter a valid email address.";
    setLoading(false);
    if (!problem) return;
    setError(problem);
    requestAnimationFrame(() => (valid ? errorRef.current : document.getElementById("haven-email"))?.focus());
  }

  async function confirmCode(value: string) {
    setError("");
    const problem = await confirmLoginCode(emailCode!.challengeId, value);
    if (problem) {
      if (problem.spent) setEmailCode((current) => current && spentCode(current));
      setError(problem.error);
      return problem.error;
    }
    enter();
  }

  const confirmLabel = booking ? "Log in and continue" : "Log in";
  if (emailCode) {
    return (
      <EmailCodeStep code={emailCode} card={false} title="Check your email" focusCode
        intro={<>If <strong>{emailCode.email}</strong> can log in with a code, we just sent one. No email? Use your password.</>}
        confirmLabel={confirmLabel} confirmingLabel="Logging in…" backLabel="Use another email or my password"
        onValueChange={(value) => { setDigits(value.length); setError(""); }}
        onConfirm={confirmCode} onResend={sendCode} onBack={() => { setEmailCode(null); setDigits(0); setError(""); }} />
    );
  }

  const byCode = view === "code";
  const params = `callbackUrl=${encodeURIComponent(callbackUrl)}${booking ? "&booking=1" : ""}`;
  const emailField = (
    <div className="haven-vault__field">
      <label htmlFor="haven-email">Email address</label>
      <input id="haven-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
        autoComplete={byCode || booking ? "email" : "username"} inputMode="email" maxLength={200} placeholder="name@example.com" required />
    </div>
  );
  return (
    <>
      <div className="haven-vault__head">
        <h1>{booking ? "Continue your booking" : byCode ? "Log in with a code" : "Welcome back"}</h1>
        <p>{byCode ? "Enter your email and we’ll send a 6-digit code. No password needed." : booking ? "Log in to finish your reservation." : "Log in with your email and password."}</p>
      </div>

      {notice && !error && <p role="status" className="haven-vault__notice">{notice}</p>}

      {error && (
        <div ref={errorRef} tabIndex={-1} role="alert" className="haven-vault__error">
          <strong>{byCode ? "We couldn’t send your code" : "We couldn’t log you in"}</strong>
          <span>{error}</span>
        </div>
      )}

      {byCode ? (
        // Separate keys: if React reused one form, the clicked button would turn into the other form's submit button.
        <form key="code" onSubmit={submitEmail} noValidate>
          {emailField}
          <button className="haven-vault__submit" disabled={loading} aria-busy={loading}>
            {loading ? "Sending code…" : "Email me a code"} <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button type="button" className="haven-vault__alternate" disabled={loading} onClick={() => show("password")}>
            <KeyRound size={18} aria-hidden="true" /> Use my password
          </button>
        </form>
      ) : (
        <form key="password" onSubmit={submit} noValidate={!booking}>
          {emailField}
          <div className="haven-vault__field">
            <label htmlFor="haven-password">Password</label>
            <div className="haven-vault__control">
              <input id="haven-password" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password" required />
              <button type="button" className="haven-vault__eye" onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </div>

          <div className="haven-vault__options">
            {rememberOffered && (
              <label className="haven-vault__remember" htmlFor="haven-remember">
                <input id="haven-remember" type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                <span>Keep me signed in</span>
              </label>
            )}
            <Link className="haven-vault__link" href={`/login?view=forgot-password&${params}`} scroll={false}>Forgot password?</Link>
          </div>

          <button className="haven-vault__submit" disabled={loading} aria-busy={loading}>
            {loading ? "Logging in…" : confirmLabel} <ArrowRight size={18} aria-hidden="true" />
          </button>
          <div>
            <button type="button" className="haven-vault__alternate" disabled={loading} onClick={() => show("code")}>
              <Mail size={18} aria-hidden="true" /> Email me a code
            </button>
            <p className="haven-vault__note">Booked without setting a password? Use a code.</p>
          </div>
        </form>
      )}
      <Link className="haven-vault__link" href={`/register?${params}`} scroll={false}>New to Haven? Create an account</Link>
    </>
  );
}
