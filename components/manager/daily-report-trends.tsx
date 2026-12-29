"use client";

import { useState, type KeyboardEvent } from "react";
import { shiftDate } from "@/lib/analytics/types";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatStayDate } from "@/lib/format";
import type { ReportIndex } from "@/lib/daily-report-history";
import type { DailyReportSnapshot } from "@/lib/front-desk-reports";

const metrics = ["collections", "arrivals", "departures"] as const;
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

export function DailyReportTrends({ date, today, index, snapshot, pick }: {
  date: string; today: string; index: ReportIndex; snapshot?: DailyReportSnapshot; pick: (day: string) => void;
}) {
  const [metric, setMetric] = useState<typeof metrics[number]>("collections");
  // Page in fortnights ending on the current Manila day. Changing days inside a
  // fortnight keeps each bar in place, including days without a submission.
  const age = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  const periodEnd = shiftDate(today, -14 * Math.floor(age / 14));
  const end = periodEnd < "0001-01-14" ? "0001-01-14" : periodEnd;
  const days = Array.from({ length: 14 }, (_, i) => {
    const day = shiftDate(end, i - 13);
    const saved = index.byDay.get(day);
    const selected = snapshot?.reportDate === day;
    const value = selected ? (metric === "collections" ? snapshot.collections.total : snapshot.reservations[metric])
      : saved?.trend?.[metric];
    const label = value == null ? (saved ? "Unavailable" : "No submission")
      : metric === "collections" ? cashMoney(value) : String(value);
    return { day, value, label };
  });
  const maximum = Math.max(1, ...days.map(({ value }) => value ?? 0));

  function move(event: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - 7, ArrowDown: i + 7, Home: 0, End: 13 }[event.key];
    if (next == null) return;
    event.preventDefault();
    event.stopPropagation();
    // Focus previews the value. Enter or Space loads only the report the user chooses.
    event.currentTarget.parentElement?.querySelectorAll("button")[Math.min(13, Math.max(0, next))]?.focus();
  }

  return <section className="si-box dr-trends" aria-label="Daily trends">
    <div className="dr-row">
      <h2>{shortDate.format(Date.parse(days[0].day))} – {shortDate.format(Date.parse(end))}</h2>
      <div className="dr-quick" role="group" aria-label="Trend metric">
        {metrics.map(key => <button key={key} aria-pressed={metric === key} onClick={() => setMetric(key)}>
          {key[0].toUpperCase() + key.slice(1)}
        </button>)}
      </div>
    </div>
    <div className="dr-bars" role="group" aria-label={metric + " by day"}>
      {days.map(({ day, value, label }, i) => <button key={day} aria-pressed={day === date} tabIndex={day === date ? 0 : -1}
        data-missing={value == null} aria-label={formatStayDate(day) + " · " + label}
        onKeyDown={event => move(event, i)} onClick={() => pick(day)}>
        <b data-day={shortDate.format(Date.parse(day))}>{label}</b>
        <i style={{ height: value == null ? 2 : `max(4px, calc(var(--dr-scale) * ${value / maximum}))` }} />
        <span>{Number(day.slice(-2))}</span>
      </button>)}
    </div>
  </section>;
}
