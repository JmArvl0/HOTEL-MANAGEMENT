import { useId, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { BedDouble, CalendarDays, Check, ChevronLeft, ChevronRight, Info, Minus, Pencil, Plus, UserRound } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { GroupRoomTools, matchesRoom, NoMatchingRooms, RoomDiagram } from "@/components/booking/group-room-tools";
import { GuestSeats } from "@/components/booking/guest-seats";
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

function Thumbnail({ src, alt = "" }: { src?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.thumb} aria-hidden={!alt || undefined}>
    {src && !failed ? <Image src={src} unoptimized alt={alt} width={72} height={56} loading="lazy" onError={() => setFailed(true)} />
      : alt ? "Photo unavailable" : <BedDouble size={22} strokeWidth={1.65} />}
  </span>;
}

function RoomPreview({ type, diagram }: { type: AvailableRoomType; diagram?: boolean }) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const photos = type.photos ?? [];
  const move = (step: number) => setIndex(current => (current + step + photos.length) % photos.length);
  return <>
    <button type="button" ref={trigger} className={styles.preview} aria-haspopup="dialog" aria-label={`${type.name} details`} onClick={() => setOpen(true)}>
      {diagram ? <span className={styles.thumb} data-plan><RoomDiagram type={type.name} /></span> : <Thumbnail src={photos[0]} />}
      <Info size={16} aria-hidden="true" />
    </button>
    {open && <Modal isOpen title={type.name} onClose={() => setOpen(false)} className={`desk-sheet ${styles.dialog} ${styles.roomModal}`}
      initialFocusRef={next} returnFocusRef={trigger}
      footer={<button type="button" className="btn btn-soft" onClick={() => setOpen(false)}>Back to rooms</button>}>
      <div className={styles.roomDetails}>
        {photos.length > 0 && <figure>
          <Thumbnail key={photos[index]} src={photos[index]} alt={`${type.name}, photo ${index + 1} of ${photos.length}`} />
          {photos.length > 1 && <figcaption onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            move(event.key === "ArrowLeft" ? -1 : 1);
          }}>
            <button type="button" aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
            <span aria-live="polite">{index + 1} / {photos.length}</span>
            <button type="button" ref={next} aria-label="Next photo" onClick={() => move(1)}><ChevronRight size={18} /></button>
          </figcaption>}
        </figure>}
        {diagram && <figure className={styles.plan}><RoomDiagram type={type.name} /><figcaption>Illustrative layout</figcaption></figure>}
        <div className={styles.roomSummary}><RoomTypeFacts type={type} /></div>
        <span>{nightCount(type.nights)}{!type.rateVaries && Number.isFinite(type.nightlyRate) && ` · ${formatPeso(type.nightlyRate)} / night`}</span>
        {type.description && <p>{type.description}</p>}
        {type.sizeSqm && <strong>{type.sizeSqm} m²</strong>}
        {!!type.amenities?.length && <ul>{type.amenities.map(item => <li key={item}>{item}</li>)}</ul>}
        <p>Room assignment and readiness are checked separately.</p>
      </div>
    </Modal>}
  </>;
}

/** How many rooms of each type, and the party spread over them. Room numbers are assigned later, as for one room. */
export function SeveralRooms({ group }: { group: ReturnType<typeof useSeveralDeskRooms> }) {
  const [floorPlan, setFloorPlan] = useState(false);
  const [search, setSearch] = useState("");
  const offers = group.offers.filter(({ type }) => matchesRoom(search, type.name, type.beds, "sleeps " + type.maxGuests));
  return <>
    <fieldset className={styles.rooms}>
      <legend>Available room types</legend>
      <p>Choose 2 to {MAX_GROUP_ROOMS} rooms by type. Assign numbers later.</p>
      <GroupRoomTools {...{ floorPlan, setFloorPlan, search, setSearch }} placeholder="Type, beds or capacity" />
      {floorPlan && !!offers.length && <small className={styles.planHint}>Illustrative layouts</small>}
      {!offers.length && <NoMatchingRooms clear={() => setSearch("")} />}
      {offers.map(({ type, count, most }) => <div key={type.id} className={`${styles.room} ${styles.countedRoom}`} data-selected={count > 0}>
          <RoomPreview type={type} diagram={floorPlan} />
          <RoomTypeFacts type={type} />
          <div className={styles.count} role="group" aria-label={`${type.name}, number of rooms`}>
            {Array.from({ length: MAX_GROUP_ROOMS + 1 }, (_, number) => <button key={number} type="button" data-room-count aria-pressed={number === count}
              disabled={number > most} onClick={() => group.setCount(type, number)}>{number}</button>)}
          </div>
        </div>)}
    </fieldset>
    {group.rooms.length > 0 && <ol className={styles.allocation} aria-label="Guests in each room">
      {group.rooms.map((room, index) => <li key={index}>
        <strong>Room {index + 1}</strong>
        <small>{room.type.name}, {guestCount(room.guests)}</small>
        <GuestSeats label={`room ${index + 1}`} guests={room.guests} capacity={room.type.maxGuests}
          canAdd={room.canAddGuest} canRemove={room.canRemoveGuest} onMove={step => group.seat(index, step)} />
      </li>)}
    </ol>}
  </>;
}

function RoomTypeFacts({ type }: { type: AvailableRoomType }) {
  return <>
    <span className={styles.details}>
      <strong>{type.name}</strong>
      <small>{type.beds} · Sleeps {type.maxGuests}</small>

      {type.stayBlock && <small className={styles.rule}>{stayBlockMessage(type.stayBlock)}</small>}
    </span>
    <span className={styles.price}>
      <strong>{formatPeso(type.subtotal)}</strong>
      <small className={styles.stock}>{type.availableUnits} available</small>
      {type.rateVaries && Number.isFinite(type.nightlyRate) &&
        <small>From {formatPeso(type.nightlyRate)} / night</small>}
    </span>
  </>;
}

export function RoomChoices({ rooms, value, onSelect }: {
  rooms: AvailableRoomType[]; value: string; onSelect: (id: string) => void;
}) {
  return <fieldset className={styles.rooms}>
    <legend>Available room types</legend>
    {rooms.map(type => <div key={type.id} className={styles.room} data-selected={value === type.id}>
      <RoomPreview type={type} />
      <label className={styles.choice}>
        <input type="radio" name="staff-booking-room" value={type.id} checked={value === type.id} onChange={() => onSelect(type.id)} />
        <RoomTypeFacts type={type} />
        <span aria-hidden="true" className={styles.marker}>{value === type.id && <Check size={13} strokeWidth={3} />}</span>
      </label>
    </div>)}
    <p>Room assignment and readiness are checked separately.</p>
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
  arrival: string; notes: string; edit?: (section: "guest" | "stay" | "room") => void;
}) {
  const guests = rooms.reduce((sum, room) => sum + room.guests, 0);
  return <div className={styles.review}>
    <ReviewItem title="Guest" icon={<UserRound size={18} />} edit={edit && (() => edit("guest"))}>
      <strong>{guest}</strong><span>{contact}</span>
    </ReviewItem>
    <ReviewItem title="Stay" icon={<CalendarDays size={18} />} edit={edit && (() => edit("stay"))}>
      <strong>{dates}</strong>
      <span>{nightCount(rooms[0].type.nights)} · {rooms.length > 1 && `${roomCount(rooms.length)} · `}{guestCount(guests)} · {source}</span>
      {arrival && <span>Arrival at {arrival}</span>}
      {notes && <span>Requests · {notes}</span>}
    </ReviewItem>
    <ReviewItem title={rooms.length > 1 ? "Rooms" : "Room type"} icon={<BedDouble size={18} />} edit={edit && (() => edit("room"))}>
      {rooms.length === 1 ? <><strong>{rooms[0].type.name}</strong><span>{rooms[0].type.beds} · Room number not assigned yet</span></>
        : <><ol className={styles.reviewRooms}>{rooms.map(({ type, guests }, index) => <li key={index}>
          <strong>Room {index + 1}: {type.name}</strong><span>{guestCount(guests)} · {formatPeso(type.subtotal)}</span>
        </li>)}</ol><span>Separate references and folios. Assign room numbers later.</span></>}
    </ReviewItem>
  </div>;
}
