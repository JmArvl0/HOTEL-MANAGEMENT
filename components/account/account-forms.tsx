"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Session } from "next-auth";
import { SessionProvider, signOut, useSession } from "next-auth/react";
import { Check, CheckCircle2, KeyRound, LockKeyhole, Pencil } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ERROR_COPY, userMessage } from "@/lib/errors";
import { FormFieldError, formFieldProps, focusFirstFormError, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { MobileNumberField, mobileDraftFromValue } from "@/components/ui/mobile-number-field";
import { NewPasswordFields, PasswordField } from "./guest-password-fields";
import { useAccountEdits } from "./account-edits";

type Profile = { name: string; email: string; mobile: string; address: string; nationality: string };

export function RetryProfile() {
  const router = useRouter();
  const [retrying, start] = useTransition();
  return <button type="button" className="btn btn-soft" disabled={retrying}
    onClick={() => start(() => router.refresh())}>{retrying ? "Loading…" : "Try again"}</button>;
}

export function ProfileForm({ defaults }: { defaults: Profile }) {
  const { update } = useSession();
  const [saved, setSaved] = useState(defaults);
  const [draft, setDraft] = useState(defaults);
  const [phone, setPhone] = useState(() => mobileDraftFromValue(defaults.mobile));
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<FormFieldErrors>({});
  const [loading, setLoading] = useState(false);
  const initialPhone = mobileDraftFromValue(saved.mobile);
  const dirty = draft.name !== saved.name || draft.address !== saved.address || draft.nationality !== saved.nationality ||
    phone.text !== initialPhone.text || phone.international !== initialPhone.international ||
    (Boolean(phone.text) && phone.countryCode !== initialPhone.countryCode);
  const onContact = useAccountEdits(dirty, loading, saved.name);

  function edited(field: keyof Profile) {
    setMessage("");
    setError("");
    if (fields[field]) {
      const remaining = { ...fields };
      delete remaining[field];
      setFields(remaining);
    }
  }

  function edit(field: "name" | "address" | "nationality", value: string) {
    edited(field);
    setDraft(previous => ({ ...previous, [field]: value }));
  }

  // Reset the picker's local country, search and validation state as one unit.
  function restore(profile: Profile) {
    setDraft(profile);
    setPhone(mobileDraftFromValue(profile.mobile));
    setRevision(current => current + 1);
    setFields({});
    setError("");
    setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || !dirty) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setLoading(true);
    setMessage("");
    setError("");
    setFields({});
    try {
      const response = await fetchPublic("/api/account/profile", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setFields(body.fields ?? {});
        focusFirstFormError(form, body.fields ?? {});
        setError(userMessage(body.error, "Unable to update your profile."));
        return;
      }
      const next = {
        name: String(body.data?.name ?? draft.name.trim()), email: saved.email, mobile: String(values.mobile ?? ""),
        address: draft.address.trim(), nationality: draft.nationality.trim(),
      };
      setSaved(next);
      restore(next);
      try {
        await update({ name: next.name });
        setMessage("Profile saved. Previous bookings are unchanged.");
      } catch {
        setMessage("Profile saved. Reload to refresh your account name.");
      }
    } catch (cause) {
      setError(userMessage(cause, "Unable to save. Your entries are preserved. Please retry."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="account-form" onSubmit={submit} aria-busy={loading}>
      <fieldset className="account-form-grid profile-fields" disabled={loading}>
        <label>Full name
          <input name="name" autoComplete="name" value={draft.name} onChange={e => edit("name", e.target.value)}
            required minLength={2} maxLength={120} {...formFieldProps(fields, "name", "account")} />
          <FormFieldError errors={fields} field="name" prefix="account" />
        </label>
        <MobileNumberField key={revision} name="mobile" required={false} draft={phone}
          onDraftChange={value => { edited("mobile"); setPhone(value); }} error={fields.mobile} errorId="account-mobile-error" />
        <label>Nationality
          <input name="nationality" value={draft.nationality} onChange={e => edit("nationality", e.target.value)}
            maxLength={80} {...formFieldProps(fields, "nationality", "account")} />
          <FormFieldError errors={fields} field="nationality" prefix="account" />
        </label>
        <label>Address
          <textarea name="address" autoComplete="street-address" value={draft.address} onChange={e => edit("address", e.target.value)}
            maxLength={300} rows={2} {...formFieldProps(fields, "address", "account")} />
          <FormFieldError errors={fields} field="address" prefix="account" />
        </label>
      </fieldset>
      <div className="profile-email">
        <LockKeyhole size={18} aria-hidden="true" />
        <div><strong>{saved.email || "No sign-in email on file"}</strong><small><Link href="/account/help#front-desk" onNavigate={onContact}>Contact Front Desk to change your email.</Link></small></div>
      </div>
      {error && <p className="booking-error" role="alert">{error}</p>}
      <div className="profile-actions">
        <span role="status">
          {dirty && !loading && <><Pencil size={16} aria-hidden="true" />Unsaved changes</>}
          {message && <><CheckCircle2 size={16} aria-hidden="true" />{message}</>}
        </span>
        <div>
          {dirty && <button type="button" className="btn btn-soft" disabled={loading} onClick={() => restore(saved)}>Discard</button>}
          <button className="btn btn-accent" disabled={!dirty || loading}>
            <Check size={16} aria-hidden="true" />{loading ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </form>
  );
}

export function PasswordForm({ guestPage = false }: { guestPage?: boolean }) {
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<FormFieldErrors>({});
  const [loading, setLoading] = useState(false);

  useAccountEdits(dirty, loading);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setMessage("");
    setError("");
    setFields({});
    if (values.newPassword !== values.confirmPassword) {
      const mismatch = { confirmPassword: "Please enter the same new password in both fields." };
      setFields(mismatch);
      focusFirstFormError(form, mismatch);
      return;
    }
    setLoading(true);
    try {
      const response = await fetchPublic("/api/account/password", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        const issues: FormFieldErrors = body.fields ?? {};
        if (issues.currentPassword || issues.newPassword || issues.confirmPassword) {
          setFields(issues);
          focusFirstFormError(form, issues);
        } else {
          const fallback = "Unable to change your password.";
          const reason = userMessage(body.error, fallback);
          setError(reason === ERROR_COPY.fields ? fallback : reason);
        }
        return;
      }
      form.reset();
      setDirty(false);
      setMessage("Password changed. Sign in again to continue.");
      await signOut({ callbackUrl: "/login?reason=password-changed" });
    } catch {
      setError("Could not confirm the password change. Try signing in with your new password before submitting again.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <form className="account-form" aria-busy={loading} onChange={event => {
      setDirty(Array.from(event.currentTarget.querySelectorAll("input")).some(input => input.value.length > 0));
      setFields({}); setError("");
    }} onSubmit={submit}>
      {guestPage && <p className="guest-password-note">You’ll sign in again after changing your password.</p>}
      <div className="account-form-grid single">
        <PasswordField name="currentPassword" fields={fields} prefix="account" guestPage={guestPage} />
        <NewPasswordFields prefix="account" fields={fields} guestPage={guestPage} />
      </div>
      {error && <p className="booking-error" role="alert">{error}</p>}
      {message && <p className="account-success"><CheckCircle2 size={16} />{message}</p>}
      <button className="btn btn-accent" disabled={loading}>
        <KeyRound size={16} />{loading ? "Updating…" : "Change password"}
      </button>
    </form>
  );
}

export function ProfileWithSession({ session, defaults }: { session: Session | null; defaults: Profile }) {
  return (
    <SessionProvider session={session} refetchOnWindowFocus={false}>
      <ProfileForm defaults={defaults} />
    </SessionProvider>
  );
}
