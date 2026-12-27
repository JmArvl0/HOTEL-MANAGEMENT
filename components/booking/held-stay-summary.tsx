"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { formatPeso } from "@/lib/format";
import { usePaymentChoice } from "./xendit-checkout";

/** A single summary, always visible beside checkout and expandable on narrow screens. */
export function HeldStaySummary({ title, deposit, children }: {
  title: string;
  deposit: number;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const payment = usePaymentChoice();
  const due = payment?.choice === "full" ? payment.total : deposit;
  return <div className="held-stay-summary">
    <button type="button" className="held-summary-toggle" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
      <span>{title}</span>
      <strong aria-live="polite">Today · {formatPeso(due)}</strong>
      <ChevronDown size={17} aria-hidden="true" />
    </button>
    <div className="held-summary-content" id={id}>{children}</div>
  </div>;
}
