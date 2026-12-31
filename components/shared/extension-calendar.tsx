"use client";

import { useState } from "react";
import { CompactCalendar, offsetDate } from "@/components/ui/compact-calendar";
import "./extension-calendar.css";

type Props = {
  current: string;
  value: string;
  onChange?: (iso: string) => void;
  disabled?: boolean;
  maxNights?: number;
};

const valid = (value: string) => /^\d{4}-\d\d-\d\d$/.test(value)
  && Number.isFinite(Date.parse(value)) && offsetDate(value, 0) === value;

/** Dates are hotel civil days. Navigation must never trigger a quote or imply availability. */
export function ExtensionCalendar({ current, ...props }: Props) {
  return valid(current) ? <CheckoutMonth key={current} current={current} {...props} /> : null;
}

function CheckoutMonth({ current, value, onChange, disabled, maxNights }: Props) {
  const limit = maxNights === undefined ? undefined : offsetDate(current, maxNights);
  const selected = valid(value) && value > current && (!limit || value <= limit) ? value : "";
  const first = offsetDate(current, 1);
  const anchor = selected || first;
  const [page, navigate] = useState({ anchor, month: anchor.slice(0, 7) });
  // Follow changes from the night stepper without snapping back while the user browses.
  if (page.anchor !== anchor) navigate({ anchor, month: anchor.slice(0, 7) });

  return <div className="extension-calendar" role="group" aria-label={onChange ? "Choose new checkout" : "Checkout dates"}>
    <CompactCalendar
      month={page.month} onMonth={month => navigate({ anchor, month })}
      start={selected} activeDate={anchor} min={current} max={onChange ? limit : selected || current}
      allowed={date => Boolean(onChange && !disabled && date > current)}
      onPick={date => onChange?.(date)}
      nightInfo={date => {
        const phase = date === current ? "current" : date === selected ? "new" : date > current && date < selected ? "extra" : "";
        const label = phase === "current" ? ", current checkout" : phase === "new" ? ", new checkout" : phase ? ", extra night" : "";
        return { label, full: false, text: phase && <span data-checkout={phase}/> };
      }}
    />
    <div className="extension-key">
      <span>Current checkout</span><span>Extra nights</span><span>New checkout</span>
    </div>
  </div>;
}
