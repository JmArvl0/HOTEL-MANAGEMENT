"use client";

import { useId, useState, type ChangeEvent } from "react";
import { Check, CircleAlert, Info, ShieldCheck } from "lucide-react";
import { PASSWORD_MIN, passwordProblem, passwordRules } from "@/lib/password-policy";
import "./password-checks.css";

const confirmation = {
  idle: "",
  typing: "Keep typing to confirm",
  mismatch: "Passwords don’t match",
  incomplete: "Check password requirements",
  matched: "Passwords match",
};

function confirmationState(password: string, confirm: string, valid: boolean, typing: boolean) {
  if (!confirm) return "idle";
  if (password === confirm) return valid ? "matched" : "incomplete";
  // Give a neutral hint mid-entry without revealing which characters are correct.
  if (typing && confirm.length < password.length) return "typing";
  return "mismatch";
}

// Store only the results. Read both inputs from the same form on each edit.
export function usePasswordChecks(confirmationError?: string) {
  const id = useId();
  const matchId = `${id}-confirmation`;
  const empty = { met: passwordRules.map(() => false), message: "", match: "idle" as keyof typeof confirmation };
  const [state, setState] = useState(empty);

  function update(event: ChangeEvent<HTMLInputElement>) {
    const form = event.currentTarget.form;
    const password = form?.querySelector<HTMLInputElement>('input[autocomplete="new-password"]:not([name="confirmPassword"])');
    const confirm = form?.querySelector<HTMLInputElement>('input[name="confirmPassword"]');
    if (!password || !confirm) return;
    const problem = passwordProblem(password.value);
    password.setCustomValidity(password.value ? problem : "");
    const met = passwordRules.map(rule => rule.test(password.value));
    const match = confirmationState(password.value, confirm.value, !problem, event.currentTarget === confirm);
    setState({ met, message: met.every(Boolean) ? problem : "", match });
  }

  const passed = state.met.filter(Boolean).length;
  const ready = passed === passwordRules.length && !state.message;
  const match = confirmationError ? "mismatch" : state.match;
  const MatchIcon = match === "matched" ? Check : match === "mismatch" ? CircleAlert : Info;
  const input = { minLength: PASSWORD_MIN, maxLength: 128, "aria-describedby": id, onChange: update };
  const requirements = (
    <div id={id} className="password-checks" role="group" aria-label="Password requirements">
      <div className="checks-heading" data-met={ready} aria-live="polite" aria-atomic="true">
        <ShieldCheck size={17} aria-hidden="true" />
        <strong>{ready ? "Requirements met" : "Password requirements"}</strong>
        <b data-error={Boolean(state.message)}>{state.message ? "Too long" : passed + " / " + passwordRules.length}</b>
      </div>
      {passwordRules.map(({ label }, index) => (
        <span key={label} data-met={state.met[index]}>
          <span className="check-mark" aria-hidden="true">{state.met[index] && <Check size={11} strokeWidth={3} />}</span>
          <span className="check-status">{state.met[index] ? "Met: " : "Not met: "}</span>{label}
        </span>
      ))}
      {state.message && <div className="checks-limit" role="alert">{state.message}</div>}
    </div>
  );
  const matchFeedback = (
    <span id={matchId} className="checks-match" role={confirmationError ? "alert" : "status"} data-state={match}>
      {match !== "idle" && <MatchIcon size={16} aria-hidden="true" />}
      {confirmationError || confirmation[match]}
    </span>
  );
  return {
    requirements, matchFeedback, id, update, reset: () => setState(empty), input,
    confirmInput: {
      ...input, "aria-describedby": matchId, "aria-invalid": match === "mismatch" || undefined,
      onBlur: () => {
        if (state.match === "typing") setState({ ...state, match: "mismatch" });
      },
    },
  };
}
