"use client";

import { Check, ArrowRight } from "lucide-react";
import { ExtensionCalendar } from "@/components/shared/extension-calendar";
import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { formatStayDate } from "@/lib/format";
import "./stay-request-fields.css";

export function RequestedCheckout({ current, value, onChange, errors = {} }: {
  current?: string; value: string; onChange: (value: string) => void; errors?: FormFieldErrors;
}) {
  const date = Date.parse(current + "T00:00:00Z");
  const minimum = Number.isFinite(date) ? new Date(date + 86400000).toISOString().slice(0,10) : undefined;
  const nights = value && minimum && value >= minimum ? (Date.parse(value) - date) / 86400000 : 0;
  return <div className="gr-extension">
    {current && minimum && <ExtensionCalendar current={current} value={value} onChange={onChange} />}
    <div className="gr-departure">
      {minimum && current && <div aria-live="polite">
        <span>Booked<strong>{formatStayDate(current)}</strong></span>
        <ArrowRight size={18} aria-hidden />
        <span>Requested<strong>{nights > 0 ? formatStayDate(value) : "Choose a date"}</strong></span>
      </div>}
      <label>Requested new check-out
        <input name="requestedCheckOut" type="date" min={minimum} value={value} onChange={event => onChange(event.target.value)}
          required {...formFieldProps(errors, "requestedCheckOut", "request")} />
      </label>
      <FormFieldError errors={errors} field="requestedCheckOut" prefix="request" />
      {nights > 0 && <strong>{nights} extra {nights === 1 ? "night" : "nights"}</strong>}
    </div>
  </div>;
}

export function RoomWishes({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div className="gr-wishes" role="group" aria-label="Preferred change">
    <strong>Preferred change</strong>
    <div>{["Quieter room", "Near the lift", "Different floor", "Other"].map(choice =>
      <button type="button" key={choice} onClick={() => onChange(value === choice ? "" : choice)} aria-pressed={value === choice}>
        {choice}{value === choice && <Check size={15} aria-hidden />}
      </button>)}</div>
  </div>;
}
