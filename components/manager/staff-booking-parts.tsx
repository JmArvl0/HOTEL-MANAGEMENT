import { useId, useState, type ReactNode } from "react";
import Image from "next/image";
import { BedDouble, CalendarDays, Check, Minus, Pencil, Plus, UserRound } from "lucide-react";
import type { AvailableRoomType } from "@/lib/booking";
import { formatPeso } from "@/lib/format";
import { guestCount, MAX_GROUP_ROOMS, nightCount, roomCount } from "@/lib/group-booking";
import { stayBlockMessage } from "@/lib/stay-rules";
import type { PlannedRoom, useSeveralDeskRooms } from "./use-several-desk-rooms";
import styles from "./staff-booking-dialog.module.css";

export function GuestIdentity({ name, contact, children }: { name: string; contact: string; children?: ReactNode }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return <>
    <span className={styles.initials} aria-hidden="true">{initials || <UserRound size={18} />}</span>
    <span className={styles.details}><strong>{name}</strong><small>{contact}</small></span>
    {children}
  </>;
}

export function ContactInput({ name, label, value, issue, onChange, email = false }: {
  name: string; label: string; value: string; issue: string; onChange: (value: string) => void; email?: boolean;
}) {
  const [touched, setTouched] = useState(false);
  const id = useId();
  const invalid = !!issue && touched;
  return <div className={styles.field}>
    <label htmlFor={id}>{label}</label>
    <input type={email ? "email" : "text"} autoComplete="off" name={name} id={id} value={value}
      required maxLength={email ? 200 : 120} onBlur={() => setTouched(true)} onInvalid={() => setTouched(true)}
      aria-invalid={invalid || undefined} aria-describedby={invalid ? id + "-error" : undefined}
      ref={input => input?.setCustomValidity(issue)} onChange={e => onChange(e.target.value)} />
    {invalid && <small id={id + "-error"} role="alert">{issue}</small>}
  </div>;
}

export function PartySize({ value, invalid, onChange }: { value: number; invalid: boolean; onChange: (count: number) => void }) {
  return <div className={styles.field}>
    <label htmlFor="staff-guest-count">Guests</label>
    <div className={styles.stepper}>
      <button type="button" aria-label="Remove a guest" disabled={value <= 1} onClick={() => onChange(Math.min(20, Math.ceil(value) - 1))}><Minus size={16} /></button>
      <input id="staff-guest-count" aria-label="Guests" type="number" inputMode="numeric" required min={1} max={20}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? "party-issue" : undefined}
        value={value || ""} onChange={e => onChange(Number(e.target.value))}
        onBlur={() => { if (!value) onChange(1); }} />
      <button type="button" aria-label="Add a guest" disabled={value >= 20} onClick={() => onChange(Math.max(1, Math.floor(value) + 1))}><Plus size={16} /></button>
    </div>
  </div>;
}

function Thumbnail({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.thumb} aria-hidden="true">
    {src && !failed ? <Image src={src} unoptimized alt="" width={72} height={56} loading="lazy" onError={() => setFailed(true)} />
      : <BedDouble size={22} strokeWidth={1.65} />}
  </span>;
}

function Counter({ value, min, max, less, more, onChange }: {
  value: number; min: number; max: number; less: string; more: string; onChange: (value: number) => void;
}) {
  return <span className={`${styles.stepper} ${styles.counter}`}>
    <button type="button" aria-label={less} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={16} aria-hidden="true" /></button>
    <output>{value}</output>
    <button type="button" aria-label={more} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={16} aria-hidden="true" /></button>
  </span>;
}

/** Several rooms of any type, with the guests in each. */
export function SeveralRooms({ group }: { group: ReturnType<typeof useSeveralDeskRooms> }) {
  return <>
    <fieldset className={styles.rooms}>
      <legend>Available room types</legend>
      <p>Choose up to {MAX_GROUP_ROOMS} rooms. Room assignment and readiness are checked separately.</p>
      {group.offers.map(({ type, count, canAdd }) => <div key={type.id} className={`${styles.room} ${styles.countedRoom}`} data-selected={count > 0} role="group" aria-label={type.name}>
          <Thumbnail src={type.photos?.[0]} />
          <RoomTypeFacts type={type} />
          <Counter value={count} min={0} max={canAdd ? count + 1 : count}
            less={`Remove a ${type.name}`} more={`Add a ${type.name}`} onChange={value => value > count ? group.add(type.id) : group.remove(type.id)} />
        </div>)}
    </fieldset>
    {group.rooms.length > 0 && <ol className={styles.roomGuests} aria-label="Guests in each room">
      {group.rooms.map((room, index) => <li key={index}>
        <span className={styles.details}><strong>Room {index + 1}: {room.type.name}</strong><small>Guests in this room, up to {room.type.maxGuests}</small></span>
        <Counter value={room.guests} min={1} max={room.type.maxGuests} less={`Remove a guest from room ${index + 1}`}
          more={`Add a guest to room ${index + 1}`} onChange={guests => group.setGuests(index, guests)} />
      </li>)}
    </ol>}
  </>;
}

function RoomTypeFacts({ type }: { type: AvailableRoomType }) {
  return <>
    <span className={styles.details}>
      <strong>{type.name}</strong>
      <small>{type.beds} · Sleeps {type.maxGuests}</small>
      <small className={styles.stock}>{type.availableUnits} available</small>
      {type.stayBlock && <small className={styles.rule}>{stayBlockMessage(type.stayBlock)}</small>}
    </span>
    <span className={styles.price}>
      <strong>{formatPeso(type.subtotal)}</strong>
      <small>{nightCount(type.nights)}</small>
      {type.nights > 1 && Number.isFinite(type.nightlyRate) &&
        <small>{type.rateVaries ? "From " : ""}{formatPeso(type.nightlyRate)} / night</small>}
    </span>
  </>;
}

export function RoomChoices({ rooms, value, onSelect }: {
  rooms: AvailableRoomType[]; value: string; onSelect: (id: string) => void;
}) {
  return <fieldset className={styles.rooms}>
    <legend>Available room types</legend>
    <p>Room assignment and readiness are checked separately.</p>
    {rooms.map(type => <label key={type.id} className={styles.room} data-selected={value === type.id}>
      <input type="radio" name="staff-booking-room" value={type.id} checked={value === type.id} onChange={() => onSelect(type.id)} />
      <Thumbnail src={type.photos?.[0]} />
      <RoomTypeFacts type={type} />
      <span aria-hidden="true" className={styles.marker}>{value === type.id && <Check size={13} strokeWidth={3} />}</span>
    </label>)}
  </fieldset>;
}

function ReviewItem({ icon, title, edit, children }: {
  icon: ReactNode; title: string; edit?: () => void; children: ReactNode;
}) {
  return <section className={styles.reviewItem}>
    <div aria-hidden="true">{icon}</div>
    <div className={styles.details}><small>{title}</small>{children}</div>
    <button type="button" aria-label={`Edit ${title.toLowerCase()}`} disabled={!edit} onClick={edit}>
      <Pencil size={14} aria-hidden="true" /> Edit
    </button>
  </section>;
}

export function BookingReview({ guest, contact, dates, source, rooms, arrival, notes, edit }: {
  guest: string; contact: string; dates: string; source: string; rooms: PlannedRoom[];
  arrival: string; notes: string; edit?: (step: number, room?: boolean) => void;
}) {
  const guests = rooms.reduce((sum, room) => sum + room.guests, 0);
  return <div className={styles.review}>
    <ReviewItem title="Guest" icon={<UserRound size={18} />} edit={edit && (() => edit(0))}>
      <strong>{guest}</strong><span>{contact}</span>
    </ReviewItem>
    <ReviewItem title="Stay" icon={<CalendarDays size={18} />} edit={edit && (() => edit(1))}>
      <strong>{dates}</strong>
      <span>{nightCount(rooms[0].type.nights)} · {rooms.length > 1 && `${roomCount(rooms.length)} · `}{guestCount(guests)} · {source}</span>
      {arrival && <span>Arrival at {arrival}</span>}
      {notes && <span>Requests · {notes}</span>}
    </ReviewItem>
    <ReviewItem title={rooms.length > 1 ? "Rooms" : "Room type"} icon={<BedDouble size={18} />} edit={edit && (() => edit(1, true))}>
      {rooms.length === 1 ? <><strong>{rooms[0].type.name}</strong><span>{rooms[0].type.beds} · Room number not assigned yet</span></>
        : <><ol className={styles.reviewRooms}>{rooms.map(({ type, guests }, index) => <li key={index}>
          <strong>Room {index + 1}: {type.name}</strong><span>{guestCount(guests)} · {formatPeso(type.subtotal)}</span>
        </li>)}</ol><span>Each room gets its own reference and folio. Room numbers not assigned yet.</span></>}
    </ReviewItem>
  </div>;
}
