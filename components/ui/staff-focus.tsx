import { SlidingRail } from "@/components/ui/sliding-rail";
import type { ReactNode } from "react";
import "@/components/manager/staff-inbox.css";
import "./staff-focus.css";

export type FocusTone = "high" | "warning" | "info" | "ok" | "plain";

/** The answer first: a sentence as the page title, one line of context, then the page's actions. */
export function FocusHeading({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return <header className="sf-heading">
    <div><h1>{title}</h1>{text && <p>{text}</p>}</div>
    {children && <div className="sf-actions">{children}</div>}
  </header>;
}

export function FocusTabs<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string; count?: number }[]; onChange: (value: T) => void;
}) {
  return <SlidingRail active={value} role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
      {option.label}{option.count !== undefined && <b>{option.count}</b>}
    </button>)}
  </SlidingRail>;
}

export const FocusTag = ({ tone = "plain", children }: { tone?: FocusTone; children: ReactNode }) =>
  <span className="sf-tag" data-tone={tone}>{children}</span>;
