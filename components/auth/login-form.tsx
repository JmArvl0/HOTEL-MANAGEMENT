"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { FormEvent, useEffect, useRef, useState } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { authDestination } from "@/lib/auth-destination";
import { confirmLoginCode, requestLoginCode, spentCode } from "@/components/auth/guest-login-code";
import { EmailCodeStep, type EmailCode } from "@/components/booking/email-code-step";

export default function LoginForm({
  callbackUrl = "/manager_dashboard",
  booking = false,
  expired = false,
  start = "code",
}: {
  callbackUrl?: string;
  booking?: boolean;
  expired?: boolean;
  start?: "code" | "password";
}) {
  const router = useRouter();
  const [view, setView] = useState(start);
  const [emailCode, setEmailCode] = useState<EmailCode | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [rememberOffered, setRememberOffered] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
    const result = await signIn("credentials", { email, password, remember: rememberOffered && remember ? "1" : "0", callbackUrl, redirect: false });
    if (result?.error) {
      setError("That email or password doesn’t match our records.");
      requestAnimationFrame(() => errorRef.current?.focus());
    } else {
      // Password accepted but OTP pending: the session is still unauthenticated.
      const fresh = await getSession();
      if (fresh?.user.otpPending) {
        router.push(`/verify?callbackUrl=${encodeURIComponent(callbackUrl)}`);
        router.refresh();
        return;
      }
      router.push(authDestination(callbackUrl));
      router.refresh();
    }
    } catch {
      setError("Could not connect to Haven. Try signing in again.");
      requestAnimationFrame(() => errorRef.current?.focus());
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
    const problem = await confirmLoginCode(emailCode!.challengeId, value);
    if (problem) {
      if (problem.spent) setEmailCode((current) => current && spentCode(current));
      return problem.error;
    }
    router.push(authDestination(callbackUrl));
    router.refresh();
  }

  if (emailCode) {
    return (
      <EmailCodeStep code={emailCode} card={false}
        intro={<>If <strong>{emailCode.email}</strong> has a guest account, we sent it a 6-digit code.</>}
        confirmLabel="Sign in" confirmingLabel="Signing in…" backLabel="Use another email or a password"
        onConfirm={confirmCode} onResend={sendCode} onBack={() => setEmailCode(null)} />
    );
  }

  const byCode = view === "code";
  return (
    <>
      <div className="haven-vault__head">
        <h1>{booking ? "Continue your booking" : "Welcome back"}</h1>
        <p>{byCode ? "Enter your email address. We’ll send you a 6-digit code to sign in." : booking ? "Sign in to complete your reservation and manage your bookings." : "Sign in with your email and password."}</p>
      </div>

      {expired && !error && (
        <p role="status" className="haven-vault__notice">
          Your session has expired. Please sign in again.
        </p>
      )}

      {error && (
        <div ref={errorRef} tabIndex={-1} role="alert" className="haven-vault__error">
          <strong>{byCode ? "We couldn’t send your code" : "We couldn’t sign you in"}</strong>
          <span>{error}</span>
          <a href="#haven-email">Go to email</a>
        </div>
      )}

      {byCode ? (
        // Separate keys: if React reused one form, the clicked button would turn into the other form's submit button.
        <form key="code" onSubmit={submitEmail} noValidate>
          <label className="haven-vault__field" htmlFor="haven-email">
            <span><Mail size={12} aria-hidden="true" /> Email address</span>
            <input id="haven-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" maxLength={200} placeholder="you@haven.com" required />
          </label>
          <button className="haven-vault__submit" disabled={loading} aria-busy={loading}>
            {loading ? "Sending code…" : "Send login code"} <ArrowRight size={15} aria-hidden="true" />
          </button>
          <p className="haven-vault__or"><span>or</span></p>
          <button type="button" className="haven-vault__alternate" disabled={loading} onClick={() => show("password")}>
            <LockKeyhole size={15} aria-hidden="true" /> Sign in with password
          </button>
          <p className="haven-vault__staff">Hotel staff sign in with a password.</p>
        </form>
      ) : (
      <form key="password" onSubmit={submit} noValidate={!booking}>
        <label className="haven-vault__field" htmlFor="haven-email">
          <span>
            <Mail size={12} aria-hidden="true" /> Email address
          </span>
          <input
            id="haven-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete={booking ? "email" : "username"}
            inputMode="email"
            placeholder="you@haven.com"
            required
          />
        </label>

        <div className="haven-vault__field" style={{ position: "relative" }}>
          <label htmlFor="haven-password">
            <span>
              <LockKeyhole size={12} aria-hidden="true" /> Password
            </span>
            <input
              id="haven-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
              required
            />
          </label>
          <button
            type="button"
            className="haven-vault__eye"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>

        <div className="haven-vault__options">
          {rememberOffered && (
            <label className="haven-vault__remember" htmlFor="haven-remember">
              <input
                id="haven-remember"
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <span>Keep me signed in on this device</span>
            </label>
          )}
          <p className="haven-vault__foot haven-vault__foot--end">
            <Link href={`/login?view=forgot-password&callbackUrl=${encodeURIComponent(callbackUrl)}${booking ? "&booking=1" : ""}`} scroll={false}>Forgot password?</Link>
          </p>
        </div>

        <button className="haven-vault__submit" disabled={loading} aria-busy={loading}>
          {loading ? "Signing in…" : booking ? "Sign in & continue" : "Sign in"} <ArrowRight size={15} aria-hidden="true" />
        </button>
        <p className="haven-vault__or"><span>or</span></p>
        <button type="button" className="haven-vault__alternate" disabled={loading} onClick={() => show("code")}>
          <Mail size={15} aria-hidden="true" /> Guest? Email me a login code
        </button>
      </form>
      )}
    </>
  );
}
