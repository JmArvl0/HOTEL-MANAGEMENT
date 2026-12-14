"use client";

import { useInitialLoad } from "@/hooks/use-initial-load";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound } from "lucide-react";
import { confirmLoginCode, requestLoginCode, spentCode } from "@/components/auth/guest-login-code";
import { PasswordForm } from "@/components/account/account-forms";
import { EmailCodeStep, type EmailCode } from "@/components/booking/email-code-step";
import { FormFieldError, focusFirstFormError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";

/** First password for a guest who signs in with emailed codes. An older sign-in needs a new code first. */
export function CreatePasswordForm({ email, onCreated, onCancel }: { email: string; onCreated: () => void; onCancel?: () => void }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [fields, setFields] = useState<FormFieldErrors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<EmailCode | null>(null);

  async function sendCode() {
    const result = await requestLoginCode(email);
    if (result.error !== undefined) return result.error;
    setCode(result.code);
  }

  async function save(verified = false) {
    const values = Object.fromEntries(new FormData(form.current!));
    setBusy(true); setError(""); setFields({});
    try {
      const response = await fetchPublic("/api/account/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
      const body = await readResponse(response);
      if (response.ok) { onCreated(); router.refresh(); return; }
      if (body.code === "CODE_REQUIRED" && !verified) { setError(await sendCode() ?? ""); return; }
      setFields(body.fields ?? {}); focusFirstFormError(form.current!, body.fields ?? {});
      setError(userMessage(body.error, "We couldn't create your password. Try again."));
    } catch { setError("We couldn't create your password. Try again."); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    if (values.get("newPassword") !== values.get("confirmPassword")) {
      const mismatch = { confirmPassword: "Please enter the same new password in both fields." };
      setError(""); setFields(mismatch); focusFirstFormError(event.currentTarget, mismatch);
      return;
    }
    void save();
  }

  async function confirm(value: string) {
    const problem = await confirmLoginCode(code!.challengeId, value);
    if (problem) { if (problem.spent) setCode(current => current && spentCode(current)); return problem.error; }
    // The form stays mounted under the code step, so the typed password is still there.
    await save(true);
    setCode(null);
  }

  return <>
    <form ref={form} className="account-form" onSubmit={submit} hidden={Boolean(code)}>
      <div className="account-form-grid single">
        <label>New password<input name="newPassword" type="password" minLength={8} maxLength={128} autoComplete="new-password" required aria-describedby="create-password-hint" {...formFieldProps(fields, "newPassword", "create-password")} /><small id="create-password-hint">At least 8 characters.</small><FormFieldError errors={fields} field="newPassword" prefix="create-password" /></label>
        <label>Confirm new password<input name="confirmPassword" type="password" minLength={8} maxLength={128} autoComplete="new-password" required {...formFieldProps(fields, "confirmPassword", "create-password")} /><FormFieldError errors={fields} field="confirmPassword" prefix="create-password" /></label>
      </div>
      {error && <p className="booking-error" role="alert">{error}</p>}
      <div className="create-password-actions">
        <button className="btn btn-accent" disabled={busy}><KeyRound size={16} aria-hidden="true" />{busy ? "Saving…" : "Create password"}</button>
        {onCancel && <button type="button" className="btn btn-soft" disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
    {code && <EmailCodeStep code={code} card={false} intro={<>You signed in a while ago. To create a password, enter the 6-digit code we sent to <strong>{code.email}</strong>.</>}
      confirmLabel="Confirm and create password" confirmingLabel="Creating password…" backLabel="Back"
      onConfirm={confirm} onResend={sendCode} onBack={() => setCode(null)} />}
  </>;
}

/** "Create password" or "Change password", whichever fits the signed-in guest. */
export function GuestPassword() {
  const [account, setAccount] = useState<{ hasPassword: boolean; email: string } | "loading" | "failed">("loading");
  const [created, setCreated] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/account/password", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      setAccount(response.ok && typeof body.hasPassword === "boolean" ? { hasPassword: body.hasPassword, email: body.email } : "failed");
    } catch { if (!signal?.aborted) setAccount("failed"); }
  }, []);
  useInitialLoad(load);

  if (created) return <p className="account-success" role="status"><CheckCircle2 size={16} aria-hidden="true" />Password created. Next time, sign in with it or with an email code.</p>;
  if (account === "loading") return <p role="status">Loading…</p>;
  if (account === "failed") return <><p role="alert">We couldn’t load your password settings.</p><button type="button" className="btn btn-soft" onClick={() => { setAccount("loading"); void load(); }}>Try again</button></>;
  if (account.hasPassword) return <PasswordForm />;
  return <>
    <p>You sign in with a code sent to your email. A password is optional.</p>
    <CreatePasswordForm email={account.email} onCreated={() => setCreated(true)} />
  </>;
}
