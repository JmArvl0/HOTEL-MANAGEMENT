"use client";

import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useKeyCard } from "@/components/auth/key-card";
import { enterAccount } from "@/components/auth/key-walk";
import { EmailCodeStep, type EmailCode } from "@/components/booking/email-code-step";

/** The second check after a correct password. The server keeps the challenge, so only its times reach the browser. */
export default function VerifyForm({ callbackUrl = "/auth/continue" }: { callbackUrl?: string }) {
  const router = useRouter();
  const [meta, setMeta] = useState<Omit<EmailCode, "challengeId"> | null>(null);
  const [dead, setDead] = useState<"expired" | "invalid" | "offline" | null>(null);
  const [digits, setDigits] = useState(0);
  const [status, setStatus] = useState<"error" | "open">();
  useKeyCard({ email: meta?.email, digits: dead ? undefined : digits, status: dead ? "error" : status });

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetchPublic("/api/auth/otp/challenge", { cache: "no-store", signal }).catch(() => null);
    if (signal?.aborted) return;
    if (!response) return setDead("offline");
    const body = await readResponse(response).catch(() => null);
    if (signal?.aborted) return;
    if (response.ok && body?.data) {
      setMeta(body.data);
      setDead(null);
    } else {
      setDead(body?.status === "expired" ? "expired" : "invalid");
    }
  }, []);

  useInitialLoad(load);

  async function confirm(code: string) {
    setStatus(undefined);
    const fallback = "That code didn’t work. Try again.";
    try {
      const response = await fetchPublic("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = await readResponse(response).catch(() => null);
      if (response.ok) {
        setStatus("open");
        enterAccount(router, callbackUrl);
        return;
      }
      setStatus("error");
      if (body?.expired) setDead("expired");
      else if (response.status === 403) setDead("invalid");
      return body?.error ?? fallback;
    } catch {
      setStatus("error");
      return "We couldn’t check the code. Try again.";
    }
  }

  async function resend() {
    const fallback = "A new code could not be sent right now.";
    try {
      const response = await fetchPublic("/api/auth/otp/resend", { method: "POST" });
      const body = await readResponse(response).catch(() => null);
      if (!response.ok || !body?.expiresAt) return body?.error ?? fallback;
      setMeta((prev) => prev && { ...prev, expiresAt: body.expiresAt, resendAvailableAt: body.resendAvailableAt });
    } catch { return fallback; }
  }

  if (dead === "offline") {
    return (
      <>
        <div className="haven-vault__head" role="status">
          <h1>We couldn’t connect</h1>
          <p>Check your connection, then try again. Your code still works.</p>
        </div>
        <button type="button" className="haven-vault__submit" onClick={() => { setDead(null); void load(); }}>Try again</button>
      </>
    );
  }

  if (dead) {
    return (
      <>
        <div className="haven-vault__head" role="status">
          <h1>{dead === "expired" ? "This code expired" : "This code no longer works"}</h1>
          <p>Log in again and we’ll email you a new one.</p>
        </div>
        <Link className="haven-vault__submit" href="/login">Back to log in <ArrowRight size={18} aria-hidden="true" /></Link>
      </>
    );
  }

  if (!meta) return <div className="haven-vault__head"><h1>Confirm it’s you</h1><p role="status">Checking your code…</p></div>;

  return (
    <EmailCodeStep code={meta} card={false} title="Confirm it’s you" focusCode
      intro={<>We sent a 6-digit code to <strong>{meta.email}</strong>.</>}
      confirmLabel="Verify and continue" confirmingLabel="Verifying…" backLabel="Back to log in"
      onValueChange={(value) => { setDigits(value.length); setStatus(undefined); }}
      onConfirm={confirm} onResend={resend} onBack={() => router.push("/login")} />
  );
}
