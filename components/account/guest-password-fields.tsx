"use client";

import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { usePasswordChecks } from "@/components/auth/password-checks";
import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

const labels = {
  currentPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm new password",
};
type FieldProps = { fields: FormFieldErrors; prefix: string; guestPage?: boolean };

export function PasswordField({ fields, prefix, name, guestPage, checks }: FieldProps & {
  name: keyof typeof labels;
  checks?: ReturnType<typeof usePasswordChecks>["input"];
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const props = formFieldProps(fields, name, prefix);
  const input = <input id={id} type={visible ? "text" : "password"} name={name} required
    autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
    {...checks} {...props}
    aria-describedby={[checks?.["aria-describedby"], props["aria-describedby"]].filter(Boolean).join(" ") || undefined} />;
  const error = <FormFieldError errors={fields} field={name} prefix={prefix} />;
  if (!guestPage) return <label>{labels[name]}{input}{error}</label>;

  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="guest-password-field">
      <label htmlFor={id}>{labels[name]}</label>
      <div>
        {input}
        <button type="button" aria-controls={id} onClick={() => setVisible(value => !value)}
          aria-label={`${visible ? "Hide" : "Show"} ${labels[name].toLowerCase()}`}>
          <Icon aria-hidden="true" size={18} />
        </button>
      </div>
      {error}
    </div>
  );
}

export function NewPasswordFields(props: FieldProps) {
  // The confirmation status also owns submission errors, so it only speaks once.
  const { confirmPassword, ...fields } = props.fields;
  const checks = usePasswordChecks(confirmPassword);
  return <>
    <PasswordField name="newPassword" checks={checks.input} {...props} />
    {props.guestPage && checks.requirements}
    <div className="password-confirmation">
      <PasswordField name="confirmPassword" checks={checks.confirmInput} {...props} fields={fields} />
      {checks.matchFeedback}
    </div>
    {!props.guestPage && checks.requirements}
  </>;
}
