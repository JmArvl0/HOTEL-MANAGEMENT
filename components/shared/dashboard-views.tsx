"use client";

import { useId, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, ChartGantt, ChevronRight, Clock3, type LucideIcon } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import "./dashboard-views.css";

export type DashboardView = "brief" | "timeline";
export type DashboardEvent = {
  id: string;
  title: string;
  detail?: string;
  time?: string;
  status?: string;
  tone?: "bad" | "warn" | "good" | "info" | "neutral";
  action?: string;
  onOpen?: () => void;
  icon?: LucideIcon;
};

export function DashboardSwitch({ value, onChange }: { value: DashboardView; onChange: (value: DashboardView) => void }) {
  return <SlidingRail className="dash-switch" role="group" aria-label="Dashboard view" active={value}>
    {([["brief", "Brief", BookOpen], ["timeline", "Timeline", ChartGantt]] as const).map(([key, label, Icon]) =>
      <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
        <Icon size={16} aria-hidden />{label}
      </button>)}
  </SlidingRail>;
}

/** A real clock label on a single operating day, never an assumed duration. */
function minuteOfDay(label?: string) {
  const match = /^(\d{1,2}):(\d{2})\s*([ap]m)?$/i.exec(label?.trim() ?? "");
  if (!match) return null;
  const [, hour, minute, period] = match;
  if (+minute > 59 || (period ? +hour > 12 || +hour === 0 : +hour > 23)) return null;
  return (period ? +hour % 12 + (period.toLowerCase() === "pm" ? 12 : 0) : +hour) * 60 + +minute;
}

export function DashboardTimeline({ title = "Timeline", items, empty = "Nothing scheduled.", clock = true }: {
  title?: string; items: DashboardEvent[]; empty?: string; clock?: boolean;
}) {
  const [id, select] = useState("");
  const [limit, setLimit] = useState(8);
  const detail = useId();
  const shown = items.slice(0, limit);
  const active = shown.find(row => row.id === id) ?? shown[0];
  const Icon = active?.icon ?? Clock3;
  const minutes = clock ? shown.map(item => minuteOfDay(item.time)).filter((n): n is number => n != null) : [];
  const start = Math.floor(Math.min(...minutes) / 60);
  const end = Math.ceil(Math.max(...minutes) / 60);
  const axis = minutes.length > 1 && end > start;
  const label = (hour: number) => (hour % 12 || 12) + (hour < 12 || hour === 24 ? " AM" : " PM");
  return <section className="dash-timeline" aria-label={title}>
    <div className="dash-schedule">
      <h2>{title}</h2>
      {axis && <div className="dash-scale" aria-hidden><span>{label(start)}</span><span>{label(end)}</span></div>}
      {!active && <p role="status">{empty}</p>}
      <div className="dash-rows">
        {shown.map(row => {
          const at = minuteOfDay(row.time);
          const RowIcon = row.icon;
          return <button type="button" key={row.id} onClick={() => select(row.id)} aria-controls={detail}
            aria-pressed={active === row} data-tone={row.tone} className="dash-event">
            <span className="dash-name">{RowIcon && <RowIcon size={16} aria-hidden/>}<span>{row.title}</span></span>
            <span className="dash-event-status">{row.status}</span>
            <span className="dash-when">{row.time}<ChevronRight size={15} aria-hidden/></span>
            {axis && at !== null && <span className="dash-line" aria-hidden><i style={{left: ((at / 60 - start) / (end - start)) * 100 + "%"}} /></span>}
          </button>;
        })}
      </div>
      {items.length > limit && <button type="button" className="dash-more" onClick={() => setLimit(limit + 8)}>Show more</button>}
    </div>
    {active && <aside className="dash-selected" id={detail} data-tone={active.tone} aria-live="polite">
      <div className="dash-topic"><Icon size={19} aria-hidden/>{active.status || title}</div>
      <div>{active.time && <small>{active.time}</small>}<h3>{active.title}</h3>{active.detail && <p>{active.detail}</p>}</div>
      {active.onOpen && <button type="button" className="dash-next" onClick={active.onOpen}>{active.action || "View details"}<ArrowRight size={17} aria-hidden/></button>}
    </aside>}
  </section>;
}

export function DashboardLead({ title, label, icon: Icon, children, action, onOpen }: {
  title: string; label: string; icon: LucideIcon; children?: ReactNode; action: string; onOpen: () => void;
}) {
  return <section className="dash-lead" aria-label={label}>
    <DashboardArt icon={Icon} />
    <div className="dash-kicker">{label}</div>
    <h2>{title}</h2>
    {children && <div className="dash-context">{children}</div>}
    <button type="button" className="dash-next" onClick={onOpen}>{action}<ArrowRight size={17} aria-hidden/></button>
  </section>;
}

export function DashboardArt({ icon: Icon }: { icon: LucideIcon }) {
  return <div className="dash-art" aria-hidden>
      <svg viewBox="0 0 160 164" fill="none" stroke="currentColor">
        <path d="M6 53 80 12l74 41v62l-74 40-74-40zM6 115l74-39 74 39M80 76V12M18 47v62l62 34 62-34V46M36 37v62l44 24 44-24V37"/>
        <path d="M6 75 80 34l74 41M6 97l74-41 74 41M18 109l62-34 62 34M55 26v63l25 14 25-14V26" strokeDasharray="3 4"/>
      </svg>
      <span><Icon aria-hidden size={31}/></span>
    </div>;
}
