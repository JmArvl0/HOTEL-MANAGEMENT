"use client";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// Shared module-level quick-overview cards — the compact operational snapshot
// above a module's filters/table (NOT the Overview dashboard's big KPI cards).
// A card carrying `queue` is a button that activates the module's EXISTING
// filter value (no duplicated filtering logic) and shows an aria-pressed
// selected state; a card without one is informational and renders as a plain
// article. Visual system lifted from the Transportation KPI cards (.mod-kpi,
// formerly .tp-kpi) — tones reuse the same semantic icon-chip accents.
export type ModuleSummaryTone = "attention" | "today" | "active" | "done" | "danger" | "gold";
export type ModuleSummaryCard = {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: ModuleSummaryTone;
  /** Filter value this card activates when clicked; absent → informational. */
  queue?: string;
  /** Disables the clickable card (e.g. module busy); only affects cards with `queue`. */
  disabled?: boolean;
  /** Optional extra content rendered under the hint (progress bar, footnote…). */
  extra?: ReactNode;
};

export function ModuleSummaryCards({ cards, activeQueue, onSelect, ariaLabel, layout }: {
  cards: ModuleSummaryCard[];
  /** Compact operational cards with short, visible shift context. */
  layout?: "workload" | "amounts";
  /** Current filter value, so a linked card can show its selected state. */
  activeQueue?: string;
  /** Activates the module's existing filter when a card is clicked. */
  onSelect?: (queue: string) => void;
  /** Accessible name for the grid; defaults to "Module summary". */
  ariaLabel?: string;
}) {
  if (cards.length === 0) return null;
  const wide = layout === "amounts";
  return <div className="mod-kpis" data-layout={layout && "workload"} role="group" aria-label={ariaLabel ?? "Module summary"}>
    {cards.map((card) => {
      const Icon = card.icon;
      const clickable = Boolean(card.queue && onSelect) && !card.disabled;
      const content = <>
        <span>{card.label}</span>
        <b>{card.value}</b>
        {card.hint && <small>{card.hint}</small>}
        {card.extra}
        {Icon && <i className={card.tone} aria-hidden="true"><Icon size={16} /></i>}
      </>;
      return clickable
        ? <button type="button" className="mod-kpi" data-wide={wide || undefined} key={card.label} aria-pressed={activeQueue === undefined ? undefined : activeQueue === card.queue} disabled={card.disabled} aria-disabled={card.disabled || undefined} onClick={() => onSelect!(card.queue!)}>{content}</button>
        : <article className="mod-kpi" data-wide={wide || undefined} key={card.label}>{content}</article>;
    })}
  </div>;
}
