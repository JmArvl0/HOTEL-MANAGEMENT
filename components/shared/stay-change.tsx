"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, Check, Clock3, Columns2, Info } from "lucide-react";
import { CompactCalendar, offsetDate } from "@/components/ui/compact-calendar";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { ChangeStay } from "@/lib/change-stay";
import { formatHotelDateTime, formatPeso, formatStayDate } from "@/lib/format";
import { isCalendarDate } from "@/lib/input-validation";
import { roomPhotoNeedsDirectUrl, roomPhotosFor } from "@/lib/room-images";
import { calculateNights } from "@/lib/room-nights";
import styles from "./stay-change.module.css";

type Stay = ChangeStay & { checkIn: string; checkOut: string };
const valid = (stay?: ChangeStay): stay is Stay =>
  !!stay?.checkIn && !!stay.checkOut && calculateNights(stay.checkIn, stay.checkOut) > 0;
const included = (stay: Stay | undefined, date: string) =>
  !!stay && date >= stay.checkIn && date < stay.checkOut;
const rateAt = (stay: Stay | undefined, date: string) =>
  included(stay, date) ? stay?.nightlyRates?.find(night => night.date === date)?.rate : undefined;

export function stayDates(stay: ChangeStay) {
  const start = stay.checkIn && isCalendarDate(stay.checkIn) ? formatStayDate(stay.checkIn) : "";
  const end = stay.checkOut && isCalendarDate(stay.checkOut) ? formatStayDate(stay.checkOut) : "";
  return start && end ? start + " – " + end : start ? "Check-in " + start : end ? "Checkout " + end : "";
}

function StayCard({ stay, label, highlight }: { stay: ChangeStay; label: string; highlight?: boolean }) {
  const [failed, setFailed] = useState("");
  const sample = !stay.photo || stay.illustrativePhoto;
  const src = stay.roomType && (sample ? roomPhotosFor(undefined, stay.roomType, { localSamples: true })[0] : stay.photo);
  const count = valid(stay) ? calculateNights(stay.checkIn, stay.checkOut) : 0;
  const when = stayDates(stay);
  return <div className={styles.card} data-new={highlight}>
    {src && failed !== src && <div className={styles.photo}>
      <Image alt="" src={src} fill sizes="(max-width: 650px) 44vw, 300px"
        unoptimized={roomPhotoNeedsDirectUrl(src)} onError={() => setFailed(src)} />
      {sample && <span>Sample</span>}
    </div>}
    <div className={styles.copy}>
      <small>{label}</small>
      {stay.roomType && <strong>{stay.roomType}</strong>}
      {when && <span>{when}</span>}
      {!!count && <span>{count} {count === 1 ? "night" : "nights"}</span>}
      {!when && !stay.roomType && <span>Stay details unavailable</span>}
    </div>
  </div>;
}

type StayProps = { current?: ChangeStay; requested: ChangeStay; currentLabel?: string; requestedLabel?: string };
export function StayComparison({ current, requested, currentLabel = "Current stay", requestedLabel = "Requested stay" }: StayProps) {
  const [mode, setMode] = useState("compare");
  const before = valid(current) ? current : undefined;
  const after = valid(requested) ? requested : undefined;
  const anchor = after || before;
  return <div className={styles.root}>
    {anchor && <SlidingRail className={styles.switcher} role="group" aria-label="Stay view" active={mode}>
      <button type="button" aria-pressed={mode === "compare"} onClick={() => setMode("compare")}><Columns2 size={15} aria-hidden/>Compare</button>
      <button type="button" aria-pressed={mode === "calendar"} onClick={() => setMode("calendar")}><CalendarDays size={15} aria-hidden/>Calendar</button>
    </SlidingRail>}
    {mode === "calendar" && anchor
      ? <ChangeCalendar key={[before?.checkIn, before?.checkOut, after?.checkIn, after?.checkOut].join("/")}
          anchor={anchor} old={before} next={after} currentLabel={currentLabel} requestedLabel={requestedLabel}/>
      : <div className={styles.pair} data-single={!current}>
          {current && <><StayCard stay={current} label={currentLabel}/>
            <span className={styles.arrow}><ArrowRight size={18} aria-hidden/></span></>}
          <StayCard stay={requested} label={requestedLabel} highlight/>
        </div>}
  </div>;
}

function ChangeCalendar({ anchor, old, next, currentLabel, requestedLabel }: {
  anchor: Stay; old?: Stay; next?: Stay; currentLabel: string; requestedLabel: string;
}) {
  const [day, select] = useState(anchor.checkIn);
  const [month, browse] = useState(day.slice(0, 7));
  const starts = [old?.checkIn, next?.checkIn].filter((date): date is string => !!date).sort();
  const ends = [old?.checkOut, next?.checkOut].filter((date): date is string => !!date).sort();
  const min = starts[0], max = offsetDate(ends[ends.length - 1], -1);
  function focus(date: string) { select(date); browse(date.slice(0, 7)); }
  function go(value: string) {
    browse(value);
    if (value !== day.slice(0, 7)) select(starts.find(date => date.startsWith(value)) ?? value + "-01");
  }
  function phase(date: string) {
    const a = included(old, date), b = included(next, date);
    return a && b ? "Both stays" : a ? currentLabel : b ? requestedLabel : "Outside the stay";
  }
  const jump = (s: Stay, name: string, changed: boolean) =>
    <button type="button" data-new={changed} onClick={() => focus(s.checkIn)} className={styles.jump}
      aria-label={["Show " + name, s.roomType, stayDates(s)].filter(Boolean).join(", ")}>
      <strong>{name}</strong><span>{s.roomType}</span><span>{stayDates(s)}</span>
    </button>;
  const left = rateAt(old, day), right = rateAt(next, day);
  return <div className={styles.calendar}>
    <div className={styles.key}>{old && jump(old, currentLabel, false)}{next && jump(next, requestedLabel, true)}</div>
    <CompactCalendar month={month} onMonth={go} onPick={focus} start={day} activeDate={day} min={min} max={max}
      nightInfo={date => ({
        label: ", " + phase(date), full: false,
        text: <span className={styles.nights} data-before={included(old, date)} data-after={included(next, date)}/>,
      })}/>
    <div className={styles.day} aria-live="polite">
      <strong>{formatStayDate(day)}</strong><span>{phase(day)}</span>
      {left != null && <span>{currentLabel} · {formatPeso(left)}</span>}
      {right != null && <span>{requestedLabel} · {formatPeso(right)}</span>}
    </div>
  </div>;
}

export function ChangePrice({ currentTotal, total, difference, nights, saved = false }: {
  currentTotal?: number | null; total?: number | null; difference?: number | null; nights?: number; saved?: boolean;
}) {
  if (total == null && difference == null) return null;
  const Icon = !difference ? ArrowRight : difference > 0 ? ArrowUpRight : ArrowDownRight;
  return <dl className={styles.prices}>
    {currentTotal != null && <div><dt>Current price</dt><dd>{formatPeso(currentTotal)}</dd></div>}
    {total != null && <div><dt>{saved ? "Quoted total" : "New total"}{nights ? " · " + nights + (nights === 1 ? " night" : " nights") : ""}</dt><dd>{formatPeso(total)}</dd></div>}
    {difference != null && <div className={styles.difference}><dt>Difference</dt><dd><Icon size={18} aria-hidden/>
      {difference === 0 ? "No change" : formatPeso(Math.abs(difference)) + (difference > 0 ? " more" : " less")}
    </dd></div>}
  </dl>;
}

export function ChangeTimeline({ status, createdAt, reviewedAt, timeZone }: {
  status: string; createdAt?: string | null; reviewedAt?: string | null; timeZone?: string;
}) {
  const outcome = status === "approved" ? "Awaiting Front Desk update" : status === "executed" ? "Booking updated"
    : status === "rejected" ? "Declined" : status === "cancelled" ? "Withdrawn" : "Under review";
  const closed = status === "rejected" || status === "cancelled";
  const pending = status === "approved" || status === "pending";
  const Icon = pending ? Clock3 : closed ? Info : Check;
  const when = (stamp?: string | null) => stamp && Number.isFinite(Date.parse(stamp)) &&
    <time dateTime={stamp}>{formatHotelDateTime(stamp, timeZone)}</time>;
  return <section className={styles.trail} aria-label="Change timeline">
    <h3>Timeline</h3>
    <ol>
      <li><Check size={17} aria-hidden/><span>Submitted{when(createdAt)}</span></li>
      {reviewedAt && ["approved", "executed"].includes(status) &&
        <li><Check size={17} aria-hidden/><span>Approved{when(reviewedAt)}</span></li>}
      <li data-current={pending} data-closed={closed}><Icon size={17} aria-hidden/><span>{outcome}{closed && when(reviewedAt)}</span></li>
    </ol>
  </section>;
}
