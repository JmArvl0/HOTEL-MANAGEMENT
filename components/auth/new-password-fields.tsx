"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { usePasswordChecks } from "@/components/auth/password-checks";

export type NewPasswordError = { field: "password" | "confirmPassword"; message: string } | null;

/** A new password, its confirmation and the live checks. The form reads both values by name. */
export function NewPasswordFields({ label = "New password", confirmLabel = "Confirm new password", error, onEdit }: {
  label?: string; confirmLabel?: string; error: NewPasswordError; onEdit: () => void;
}) {
  const [show, setShow] = useState(false);
  const checks = usePasswordChecks(error?.field === "confirmPassword" ? error.message : undefined);
  const type = show ? "text" : "password";
  const passwordError = error?.field === "password" ? error.message : "";
  const errorId = `${checks.id}-error`;
  return (
    <>
      <div className="haven-vault__field">
        <label htmlFor={`${checks.id}-new`}>{label}</label>
        <div className="haven-vault__control">
          <input id={`${checks.id}-new`} name="password" type={type} autoComplete="new-password" required {...checks.input}
            aria-invalid={Boolean(passwordError) || undefined}
            aria-describedby={checks.id + (passwordError ? ` ${errorId}` : "")}
            onChange={(event) => { checks.update(event); onEdit(); }} />
          <button type="button" className="haven-vault__eye" aria-label={show ? "Hide passwords" : "Show passwords"}
            aria-pressed={show} onClick={() => setShow(!show)}>
            {show ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>
        {passwordError && <small id={errorId} role="alert" className="form-field-error">{passwordError}</small>}
      </div>
      <div className="haven-vault__field password-confirmation">
        <label htmlFor={`${checks.id}-confirm`}>{confirmLabel}</label>
        <input id={`${checks.id}-confirm`} name="confirmPassword" type={type} autoComplete="new-password" required {...checks.confirmInput}
          onChange={(event) => { checks.update(event); onEdit(); }} />
        {checks.matchFeedback}
      </div>
      {checks.requirements}
    </>
  );
}
