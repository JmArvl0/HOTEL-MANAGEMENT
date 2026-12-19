"use client";

import { useId, useState, type ChangeEvent } from "react";
import { CheckCircle2, Circle, ShieldCheck } from "lucide-react";
import { PASSWORD_MIN, passwordProblem, passwordRules } from "@/lib/password-policy";
import "./password-checks.css";

// Store only the results. Read both inputs from the same form on each edit.
export function usePasswordChecks() {
  const id = useId();
  const empty = { met: passwordRules.map(() => false), message: "", match: "" };
  const [state, setState] = useState(empty);

  function update(event: ChangeEvent<HTMLInputElement>) {
    const form = event.currentTarget.form;
    const password = form?.querySelector<HTMLInputElement>('input[autocomplete="new-password"]:not([name="confirmPassword"])');
    const confirm = form?.querySelector<HTMLInputElement>('input[name="confirmPassword"]');
    if (!password || !confirm) return;
    const problem = passwordProblem(password.value);
    password.setCustomValidity(password.value ? problem : "");
    const met = passwordRules.map(rule => rule.test(password.value));
    const match = !confirm.value ? "" : password.value === confirm.value ? "Passwords match" : "Passwords don’t match yet";
    setState({ met, message: met.every(Boolean) ? problem : "", match });
  }

  const passed = state.met.filter(Boolean).length;
  const ready = passed === passwordRules.length && !state.message;
  const feedback = (
    <div id={id} className="password-checks" aria-live="polite" aria-label="Password requirements">
      <div className="checks-heading" data-met={ready}>
        <ShieldCheck size={17} aria-hidden="true" />
        <strong>{ready ? "Requirements met" : "Password requirements"}</strong>
        <b>{state.message ? "Too long" : passed + " / " + passwordRules.length}</b>
      </div>
      {passwordRules.map(({ label }, index) => {
        const Icon = state.met[index] ? CheckCircle2 : Circle;
        return <span key={label} data-met={state.met[index]}>
          <Icon size={15} aria-hidden="true" />
          <span className="check-status">{state.met[index] ? "Met: " : "Not met: "}</span>{label}
        </span>;
      })}
      {state.message && <small>{state.message}</small>}
      <div className="checks-match" role="status" data-met={state.match === "Passwords match"}>{state.match}</div>
    </div>
  );
  return {
    feedback, id, update, reset: () => setState(empty),
    input: { minLength: PASSWORD_MIN, maxLength: 128, "aria-describedby": id, onChange: update },
  };
}
