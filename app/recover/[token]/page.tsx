"use client";
import { usePasswordChecks } from "@/components/auth/password-checks";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { FormEvent, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";

/** Set a new password from a one-time recovery link. */
export default function RecoverPage() {
  const checks = usePasswordChecks();
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetchPublic(`/api/recover/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: form.get("password"), confirmPassword: form.get("confirmPassword") }),
      });
      const body = await readResponse(response).catch(() => null);
      if (!response.ok) {
        setError(userMessage(body?.error, "Unable to reset access."));
        return;
      }
      router.push("/login?recovered=1");
    } catch { setError("Could not confirm the reset. Try signing in with the new password before sending another request."); }
    finally { setBusy(false); }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <p className="eyebrow">Secure account recovery</p>
        <h1>Choose a new password</h1>
        <p>This one-time link expires after one hour and cannot be reused.</p>
        <form onSubmit={submit}>
          <label>New password<input name="password" type="password" {...checks.input} required autoComplete="new-password" /></label>
          <div className="password-confirmation">
            <label>Confirm password<input name="confirmPassword" type="password" {...checks.confirmInput} required autoComplete="new-password" /></label>
            {checks.matchFeedback}
          </div>
          {checks.requirements}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-accent" disabled={busy} aria-busy={busy}>{busy ? "Securing account…" : "Set password and activate"}</button>
        </form>
        <Link href="/login">Back to sign in</Link>
      </section>
    </main>
  );
}
