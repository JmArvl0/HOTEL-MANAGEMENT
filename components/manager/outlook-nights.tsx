import { Check } from "lucide-react";
import { useId } from "react";
import type { OutlookDay } from "@/lib/analytics/long-range";
import { forecastDay } from "./forecast-workspace";
import styles from "./forecast-workspace.module.css";

const weekday = new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" });

export function OutlookNights({ days, today, selected, onSelect }: {
  days: OutlookDay[];
  today: string;
  selected: string;
  onSelect: (date: string) => void;
}) {
  const name = useId();
  // Management may have additional dates. Keep the strip on the selected week.
  const index = days.findIndex(day => day.date === selected);
  const weekStart = Math.floor(Math.max(index, 0) / 7) * 7;
  const start = Math.min(weekStart, Math.max(0, days.length - 7));
  const week = days.length === 8 ? days : days.slice(start, start + 7);
  return <fieldset className={styles.nights}>
    <legend>Choose a hotel night</legend>
    <div data-count={week.length}>
      {week.map(day => {
        const expected = day.predictedOccupancyPct;
        const available = day.roomsAvailableToSell;
        return <label key={day.date}>
          <input type="radio" name={name} value={day.date} checked={selected === day.date}
            onChange={() => onSelect(day.date)} />
          <span className={styles.nightDate}>{day.date === today ? "Today" : weekday.format(new Date(day.date + "T00:00:00Z"))} <time dateTime={day.date}>{forecastDay(day.date)}</time>{selected === day.date && <Check size={16} aria-hidden="true" />}</span>
          <strong>{day.totalRooms ? `${expected ?? day.knownOccupancyPct}%` : "—"}</strong>
          <span>{!day.totalRooms ? "No capacity" : expected == null ? "Booked" : "Expected"}</span>
          <small>{!day.totalRooms || available == null ? "Unavailable" : day.overbookedRooms > 0
            ? `${day.overbookedRooms} over capacity` : `${available} available now`}</small>
        </label>;
      })}
    </div>
  </fieldset>;
}
