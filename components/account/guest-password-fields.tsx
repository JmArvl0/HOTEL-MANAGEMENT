"use client";

import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { usePasswordChecks } from "@/components/auth/password-checks";

export function NewPasswordFields({ fields, prefix }: { fields: FormFieldErrors; prefix: string }) {
  const checks = usePasswordChecks();
  return <>
    {(["newPassword", "confirmPassword"] as const).map(name => {
      const props = formFieldProps(fields, name, prefix);
      return <label key={name}>{name === "newPassword" ? "New password" : "Confirm new password"}
        <input type="password" name={name} autoComplete="new-password" required {...checks.input} {...props}
          aria-describedby={[checks.id, props["aria-describedby"]].filter(Boolean).join(" ")} />
        <FormFieldError errors={fields} field={name} prefix={prefix} />
      </label>;
    })}
    {checks.feedback}
  </>;
}
