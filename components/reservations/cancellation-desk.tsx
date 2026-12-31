"use client";

import { useState } from "react";
import { CalendarClock, Check, ChevronDown, LockKeyhole } from "lucide-react";
import type { CancellationPolicyWindows, CancellationPreview } from "@/lib/cancellation-preview";
import { formatPeso, formatStayDate } from "@/lib/format";
import { roomCount } from "@/lib/group-booking";
import styles from "./cancellation-desk.module.css";

type Room = { id: string; roomType: string; roomNumber: string | null; position: number };
type Row = CancellationPreview & { id: string; roomType?: string };
export type DeskPreview = CancellationPreview & { rooms?: Row[] };

function offsetDay(checkIn: string, days: number) {
  const at = Date.parse(checkIn.slice(0, 10) + "T00:00:00Z");
  return formatStayDate(new Date(at - 86400000 * days).toISOString().slice(0, 10));
}

/** Time windows are from the reservation, not today's hotel settings. */
export function CancellationTimeline({ checkIn, policy, daysBefore, historical = false }: {
  checkIn: string; policy: CancellationPolicyWindows; daysBefore: number | null; historical?: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  if (!Number.isFinite(Date.parse(checkIn))) return null;
  const { fullRefundDays: full, partialRefundDays: partial, partialRefundBasisPoints } = policy;
  const bands = [
    { from: full, label: "Full deposit", dates: "Through " + offsetDay(checkIn, full), meaning: "No deposit is kept." },
    ...(full > partial ? [{
      from: partial, label: partialRefundBasisPoints / 100 + "% back",
      dates: offsetDay(checkIn, full - 1) + (full - 1 === partial ? "" : " – " + offsetDay(checkIn, partial)),
      meaning: (10000 - partialRefundBasisPoints) / 100 + "% of the settled deposit is kept.",
    }] : []),
    { from: -Infinity, label: "No deposit refund", dates: "From " + offsetDay(checkIn, partial - 1), meaning: "The hotel keeps the settled deposit." },
  ];
  const active = daysBefore == null ? -1 : bands.findIndex(band => daysBefore >= band.from);
  const index = selected ?? active;
  return <div className={styles.timeline}>
    <div className={styles.axis} role="group" aria-label="Deposit refund windows">
      {bands.map((band, i) => <button type="button" key={band.from} aria-pressed={index === i}
        onClick={() => setSelected(index === i ? null : i)}>
        <strong>{band.label}</strong><i aria-hidden="true" />
        <span>{band.dates}</span>
        {i === active && <b><Check size={14} aria-hidden="true"/>{historical ? "Applied" : "Today"}</b>}
      </button>)}
    </div>
    <p aria-live="polite">{bands[index]?.meaning} Dates follow {policy.hotelTimezone} time.</p>
  </div>;
}

function Policy({ data }: { data: DeskPreview }) {
  const rooms = data.rooms ?? [];
  const mixed = rooms.some(room => room.checkIn !== data.checkIn || JSON.stringify(room.policy) !== JSON.stringify(data.policy));
  const available = data.checkIn && data.policy;
  if (!available && !data.policySummary) return null;
  return <details className={styles.policy}>
    <summary><CalendarClock size={17} aria-hidden="true"/>Refund policy<ChevronDown size={16} aria-hidden="true"/></summary>
    {mixed ? rooms.map((room, index) => <div key={room.id}>
      <strong>{room.roomType || "Room"} · {index + 1}</strong>
      {room.checkIn && room.policy && <CancellationTimeline checkIn={room.checkIn} policy={room.policy} daysBefore={room.daysBefore}/>}
    </div>) : data.checkIn && data.policy
      ? <CancellationTimeline checkIn={data.checkIn} policy={data.policy} daysBefore={data.daysBefore}/>
      : <p>{data.policySummary}</p>}
  </details>;
}

export function SettlementPreview({ data, guest, noShow }: { data: DeskPreview; guest?: boolean; noShow?: boolean }) {
  const total = data.netPaid;
  return <section className={styles.settlement} aria-label="Cancellation and refund">
    <div className={styles.amount} aria-live="polite"><span>{guest ? "You get back" : "Estimated refund"}</span><strong>{formatPeso(data.eligibleAmount)}</strong></div>
    {total > 0 && <div aria-hidden="true" className={styles.meter}><i style={{ width: Math.min(100, 100 * data.eligibleAmount / total) + "%" }}/></div>}
    <dl>
      <div><dt>{guest ? "You paid" : "Net paid"}</dt><dd>{formatPeso(total)}</dd></div>
      {total !== data.depositPaid && <div><dt>Settled deposit</dt><dd>{formatPeso(data.depositPaid)}</dd></div>}
      <div><dt>{noShow ? "No-show fee" : "Cancellation fee"}</dt><dd>{formatPeso(data.feeAmount)}</dd></div>
      {data.retainedCharges > 0 && <div><dt>Transportation charges</dt><dd>{formatPeso(data.retainedCharges)}</dd></div>}
    </dl>
    {data.eligibleAmount > 0 && <p>{guest ? "Finance sends the refund. Follow it in Payments & Folio." : "Finance handles the payout."}</p>}
    {!noShow && <Policy data={data}/>}
  </section>;
}

/** A room symbol only. The actual bed count and layout cannot be inferred from a room type. */
function RoomSymbol() {
  return <svg className={styles.plan} viewBox="0 0 110 62" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 56V5h100v51H30" strokeWidth="2.5" />
    <path d="M5 56V32a24 24 0 0 1 24 24M79 5v51M79 32h26" opacity=".45"/>
    <rect x="35" y="10" width="34" height="37" rx="3" fill="currentColor" fillOpacity=".08"/>
    <rect x="39" y="13" width="12" height="7" rx="2"/><rect x="53" y="13" width="12" height="7" rx="2"/>
    <path d="M35 23h34M35 26h34M12 13h13v12H12z"/><circle cx="92" cy="18" r="7"/><path d="M86 41h12v8H86z"/>
  </svg>;
}

export function CancellationRooms({ rooms, picked, onPick, together, locked, preview, readOnly }: {
  rooms: Room[]; picked: string[]; onPick: (ids: string[]) => void; together: boolean;
  locked: boolean; preview?: DeskPreview; readOnly?: boolean;
}) {
  const all = rooms.length === picked.length;
  const kept = rooms.filter(room => !picked.includes(room.id));
  return <fieldset className={styles.rooms}>
    <legend>{readOnly ? "Preview rooms" : "Rooms to cancel"}</legend>
    {together ? <p><LockKeyhole size={16} aria-hidden="true"/>One unpaid checkout covers these rooms. Cancel them together.</p>
      : <button className={styles.select} type="button" disabled={locked} onClick={() => onPick(all ? [] : rooms.map(room => room.id))}>
        {all ? "Clear selection" : "Select all"}
      </button>}
    <div className={styles.cards}>{rooms.map(room => {
      const checked = picked.includes(room.id);
      const quote = preview?.rooms?.find(item => item.id === room.id);
      return <label key={room.id} className={styles.room} data-picked={checked}>
        {!together && <input type="checkbox" checked={checked} disabled={locked}
          onChange={event => onPick(rooms.filter(item => room.id === item.id ? event.target.checked : picked.includes(item.id)).map(item => item.id))}/>}
        <RoomSymbol/>
        <span><b>{room.roomNumber ? "Room " + room.roomNumber : "Room " + room.position}</b>
          <span>{room.roomType}</span>
          {checked && quote && <small>Refund · {formatPeso(quote.eligibleAmount)}</small>}
          {!checked && <small>Keep booked</small>}</span>
      </label>;
    })}</div>
    {!together && <p role="status">{!picked.length ? "Choose at least one room." : all ? "This cancels the whole booking."
      : roomCount(kept.length) + (kept.length === 1 ? " stays" : " stay") + " booked."}
      {!!kept.length && picked.length > 0 && kept.every(room => room.roomNumber) && <strong>{kept.map(room => room.roomNumber).join(", ")}</strong>}
    </p>}
  </fieldset>;
}
