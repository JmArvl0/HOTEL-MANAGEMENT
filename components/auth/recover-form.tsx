"use client";
import { useKeyCard } from "@/components/auth/key-card";
import { NewPasswordFields, type NewPasswordError } from "@/components/auth/new-password-fields";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Set a new password from a one-time recovery link. */
export function RecoverForm({ token }: { token: string }) {
  const router = useRouter();
  const [passwordError, setPasswordError] = useState<NewPasswordError>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useKeyCard({ status: saved ? "open" : error || passwordError ? "error" : undefined });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("confirmPassword")) {
      setPasswordError({ field: "confirmPassword", message: "Please enter the same password in both fields." });
      return;
    }
    setBusy(true);
    setError("");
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
      setSaved(true);
      router.push("/login?recovered=1");
    } catch { setError("Could not confirm the reset. Try logging in with the new password before sending another request."); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="haven-vault__head">
        <h1>Choose a new password</h1>
        <p>This one-time link expires after one hour and cannot be reused.</p>
      </div>
      <form onSubmit={submit}>
        <NewPasswordFields error={passwordError} onEdit={() => { setPasswordError(null); setError(""); }} />
        {error && <p className="haven-vault__error" role="alert">{error}</p>}
        <button className="haven-vault__submit" disabled={busy} aria-busy={busy}>{busy ? "Securing account…" : "Set password and activate"} <ArrowRight size={18} aria-hidden="true" /></button>
      </form>
      <Link className="haven-vault__link" href="/login">Back to log in</Link>
    </>
  );
}
