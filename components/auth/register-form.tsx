"use client";
import { useKeyCard } from "@/components/auth/key-card";
import { NewPasswordFields, type NewPasswordError } from "@/components/auth/new-password-fields";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { FormFieldError, focusFirstFormError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { FormEvent, useRef, useState } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { MobileNumberField } from "@/components/ui/mobile-number-field";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { authDestination } from "@/lib/auth-destination";

export function RegisterForm({ callbackUrl, booking = false }: { callbackUrl: string; booking?: boolean }) {
  const router = useRouter();
  const [fields, setFields] = useState<FormFieldErrors>({});
  const pending = useRef(false);
  const [error, setError] = useState("");
  const [passwordError, setPasswordError] = useState<NewPasswordError>(null);
  const [loading, setLoading] = useState(false);
  // Both steps stay in one form, so the account is still created in a single save.
  const [step, setStep] = useState<"details" | "password">("details");
  const [person, setPerson] = useState({ name: "", email: "" });
  const [opened, setOpened] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useKeyCard({ ...person, status: opened ? "open" : error || passwordError || Object.keys(fields).length ? "error" : undefined });

  function go(next: typeof step) {
    setStep(next);
    setError("");
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>(next === "password" ? '[name="password"]' : '[name="firstName"]')?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError("");
    setFields({});
    setPasswordError(null);
    if (step === "details") return go("password");
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (values.password !== values.confirmPassword) {
      setPasswordError({ field: "confirmPassword", message: "Please enter the same password in both fields." });
      requestAnimationFrame(() => form.querySelector<HTMLInputElement>('[name="confirmPassword"]')?.focus());
      return;
    }
    setLoading(true); pending.current = true;
    let created = false;
    try {
    const response = await fetchPublic("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const body = await readResponse(response).catch(() => ({}));
    if (!response.ok) {
      setLoading(false);
      setFields(body.fields ?? {});
      if (body.field && body.field !== "password" && body.field !== "confirmPassword") {
        setStep("details");
        focusFirstFormError(form, body.fields ?? {});
      }
      else if (body.field === "password" || body.field === "confirmPassword") {
        const field = body.field as "password" | "confirmPassword";
        setPasswordError({ field, message: body.error });
        requestAnimationFrame(() => form.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus());
      } else {
        setError(userMessage(body.error, "We couldn't create your account. Please check the details and try again."));
        requestAnimationFrame(() => errorRef.current?.focus());
      }
      return;
    }
    created = true;
    const result = await signIn("credentials", { email: values.email, password: values.password, callbackUrl, redirect: false });
    setLoading(false);
    if (!result || result.error) {
      setError("Account created, but we couldn't send your email code. Log in to get a new one.");
      return;
    }
    const fresh = await getSession();
    if (fresh?.user.otpPending) {
      router.push(`/verify?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      router.refresh();
      return;
    }
    setOpened(true);
    router.push(authDestination(callbackUrl));
    router.refresh();
    } catch {
      setError(created ? "Account created. Log in to continue." : "Could not confirm registration. If the account was created, you can log in with these details.");
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally { pending.current = false; setLoading(false); }
  }

  const loginHref = `/login?callbackUrl=${encodeURIComponent(callbackUrl)}${booking ? "&booking=1" : ""}`;
  const choosing = step === "password";
  return (
    <>
      {choosing && (
        <button type="button" className="haven-vault__back" disabled={loading} onClick={() => go("details")}>
          <ArrowLeft size={18} aria-hidden="true" /> Back
        </button>
      )}
      <div className="haven-vault__head">
        <h1 id="register-title">{choosing ? "Choose a password" : "Create your account"}</h1>
        <p>{choosing ? <>This is for <strong>{person.email}</strong>.</> : "Your details first, then a password. We’ll confirm your email with a code."}</p>
      </div>

      {error && (
        <div ref={errorRef} tabIndex={-1} role="alert" className="haven-vault__error">
          <strong>{error.startsWith("Account created") ? "One more step" : "We couldn’t create your account"}</strong>
          <span>{error}</span>
        </div>
      )}

      <form ref={formRef} onSubmit={submit} onChange={(event) => {
        const read = (name: string) => event.currentTarget.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value ?? "";
        setPerson({ name: `${read("firstName")} ${read("lastName")}`.trim(), email: read("email") });
      }}>
        <fieldset hidden={choosing} aria-labelledby="register-title">
          <div className="haven-vault__row">
            <div className="haven-vault__field">
              <label htmlFor="register-first-name">First name</label>
              <input id="register-first-name" name="firstName" required maxLength={80} autoComplete="given-name" placeholder="Ava" {...formFieldProps(fields, "firstName", "register-field")} />
              <FormFieldError errors={fields} field="firstName" prefix="register-field" />
            </div>
            <div className="haven-vault__field">
              <label htmlFor="register-last-name">Last name</label>
              <input id="register-last-name" name="lastName" required maxLength={80} autoComplete="family-name" placeholder="Reyes" {...formFieldProps(fields, "lastName", "register-field")} />
              <FormFieldError errors={fields} field="lastName" prefix="register-field" />
            </div>
          </div>
          <MobileNumberField name="phone" className="haven-vault__field" error={fields.phone} errorId="register-field-phone-error" />
          <div className="haven-vault__field">
            <label htmlFor="register-email">Email address</label>
            <input id="register-email" name="email" type="email" required maxLength={200} autoComplete="email" placeholder="name@example.com" {...formFieldProps(fields, "email", "register-field")} />
            <FormFieldError errors={fields} field="email" prefix="register-field" />
          </div>
          {!choosing && <button className="haven-vault__submit">Continue <ArrowRight size={18} aria-hidden="true" /></button>}
        </fieldset>
        {/* Disabled until it is shown, so its empty fields never block Continue. */}
        <fieldset hidden={!choosing} disabled={!choosing} aria-labelledby="register-title">
          <NewPasswordFields label="Password" confirmLabel="Confirm password" error={passwordError} onEdit={() => setPasswordError(null)} />
          <p className="haven-vault__note">Read how Haven uses your information in the <Link href="/privacy">guest privacy notice</Link>.</p>
          <button className="haven-vault__submit" disabled={loading} aria-busy={loading}>
            {loading ? "Creating account…" : booking ? "Create account and continue" : "Create account"} <ArrowRight size={18} aria-hidden="true" />
          </button>
        </fieldset>
      </form>
      {(!choosing || error) && <Link className="haven-vault__link" href={loginHref} scroll={false}>Have an account? Log in</Link>}
    </>
  );
}
