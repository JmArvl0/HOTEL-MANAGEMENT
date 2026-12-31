"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck, Clock3, CreditCard, DoorOpen, Info, Layers3, UsersRound } from "lucide-react";
import type { BookingGroup, GroupReservation } from "@/lib/booking-groups";
import { formatPeso, formatStayDate } from "@/lib/format";
import { guestCount, roomCount, sumPesos } from "@/lib/group-booking";
import { roomPhotosFor } from "@/lib/room-images";
import { GroupRoomTools, matchesRoom, NoMatchingRooms, RoomDiagram } from "./group-room-tools";
import { RoomPhoto } from "./room-photo";
import styles from "./linked-rooms.module.css";

type Props = {
  rooms: BookingGroup["rooms"]; reference?: string; currentId?: string; note?: string;
  passes?: boolean; operational?: boolean; today?: string; children?: ReactNode;
  onOpen?: (id: string) => void; onCollect?: () => void; onCancel?: () => void;
};
const staffPeso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const closed: Record<string, string> = { pending: "Awaiting payment", checked_out: "Checked out", cancelled: "Cancelled", no_show: "No-show" };

function state(room: GroupReservation, today?: string) {
  if (room.status === "checked_in") return { tone: "good", text: "Checked in", icon: DoorOpen };
  if (room.status !== "confirmed") return { tone: room.status === "pending" ? "wait" : "closed", text: closed[room.status] ?? "Closed", icon: Info };
  if (!today) return { tone: "good", text: "Confirmed", icon: CircleCheck };
  if (room.checkIn > today) return { tone: "later", text: "Arriving later", icon: Clock3 };
  if (!room.roomNumber) return { tone: "wait", text: "Needs a room", icon: Info, action: "Assign a room" };
  return room.roomReady ? { tone: "ready", text: "Ready", icon: CircleCheck, action: "Check in" }
    : { tone: "wait", text: "Not ready yet", icon: Clock3 };
}
const dueKnown = (room: GroupReservation) => room.balanceAvailable !== false && Number.isFinite(room.balance);
const floorOf = (room: GroupReservation) => room.roomNumber && room.floor != null ? room.floor : null;
const assigned = (room: GroupReservation, size: number) => room.roomNumber ? "Room " + room.roomNumber : `Room ${room.position} of ${size}`;

export function LinkedRooms({ rooms, reference, currentId, note, passes, operational, today, onOpen, onCollect, onCancel, children }: Props) {
  const [floorPlan, setFloorPlan] = useState(false);
  const [search, setSearch] = useState("");
  const heading = useId();
  const money = onOpen ? staffPeso.format : formatPeso;
  const active = rooms.filter(room => room.status === "confirmed" || room.status === "checked_in");
  const checkedIn = active.filter(room => room.status === "checked_in").length;
  const due = active.every(dueKnown) ? sumPesos(active.map(room => room.balance)) : null;
  const visible = rooms.filter(room => matchesRoom(search, assigned(room, rooms.length), room.confirmationNumber,
    room.roomType, room.guestName, state(room, today).text, room.status.replaceAll("_", " "),
    room.roomNumber == null ? "unassigned" : room.floor == null ? "floor pending" : "floor " + room.floor));
  const floors = [...new Set(visible.map(floorOf))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  function card(room: GroupReservation) {
    const selected = room.id === currentId;
    const { tone, text, icon: Icon, action } = state(room, today);
    const photo = room.photo || roomPhotosFor(undefined, room.roomType, { localSamples: true })[0];
    const name = assigned(room, rooms.length);
    const next = operational && action ? action : "Open booking";
    const amount = dueKnown(room) ? money(room.balance) : "Unavailable";
    return <li key={room.id} className={styles.card} aria-current={selected ? "true" : undefined}>
      {floorPlan ? <RoomDiagram type={room.roomType}/> : <span className={styles.image}>
        <RoomPhoto src={photo} alt="" fill sizes="(max-width: 620px) 110px, 310px"/>
        {!room.photo && <small>Sample</small>}
      </span>}
      <div className={styles.body}>
        <div className={styles.top}><strong>{name}</strong>
          <span className={styles.badge} data-tone={tone}><Icon size={14} aria-hidden/>{text}</span>
        </div>
        <div className={styles.room}><b>{room.roomType}</b><span><UsersRound size={15} aria-hidden/>{guestCount(room.guests)}</span></div>
        <details>
          <summary aria-label={`Stay details for ${name.toLowerCase()}`}>Stay details</summary>
          <div className={styles.meta}>
            <strong>{room.confirmationNumber}</strong>
            {room.guestName && <span>{room.guestName}</span>}
            <span>{formatStayDate(room.checkIn)} – {formatStayDate(room.checkOut)}</span>
            {room.roomNumber ? room.floor != null && <span>Floor {room.floor}</span> : <span>No room assigned</span>}
            {dueKnown(room) && <span>Total {money(room.total)} · Paid {money(room.paid)}</span>}
          </div>
        </details>
        <div className={styles.bottom}>
          <span>{["confirmed", "checked_in"].includes(room.status) ? "Left to pay" : "Folio balance"}<b>{amount}</b></span>
          {selected ? <span className={styles.here}>{onOpen ? "Open now" : "This room"}</span> :
            onOpen ? <button type="button" aria-label={`${next}, room ${room.position}, ${room.roomType}`} onClick={() => onOpen(room.id)}>
              {next} <ArrowRight size={15} aria-hidden/></button>
              : <Link prefetch={false} href={`/my-reservations/${room.id}`} aria-label={passes ? `Open pass for ${name.toLowerCase()}` : `Open room ${room.position}, ${room.roomType}`}>
                {passes ? "Open pass" : "Open"} <ArrowRight size={15} aria-hidden/></Link>}
        </div>
      </div>
    </li>;
  }
  return <section aria-labelledby={heading} className={styles.board} data-staff={!!onOpen}>
    <div className={styles.header}>
      <h2 id={heading}><Layers3 size={19} aria-hidden/>{passes ? "Your room passes" : roomCount(rooms.length) + " booked together"}</h2>
      {reference && <strong>{reference}</strong>}
    </div>
    <GroupRoomTools {...{ floorPlan, setFloorPlan, search, setSearch }} placeholder="Room, type, guest or status"/>
    {!visible.length ? <NoMatchingRooms clear={() => setSearch("")}/> : floorPlan ? <>
      <p className={styles.legend}>Illustrative layouts · Grouped by assigned floor</p>
      <div className={styles.levels}>{floors.map(floor => <div key={floor ?? "none"} className={styles.level}>
        <h3>{floor === null ? "Floor pending" : "Floor " + floor}</h3>
        <ol className={styles.cards}>{visible.filter(room => floorOf(room) === floor).map(card)}</ol>
      </div>)}</div>
    </> : <ol className={styles.cards}>{visible.map(card)}</ol>}
    {!!active.length && <div className={styles.strip}>
      <div className={styles.progress}>
        <strong>{checkedIn || today ? `${checkedIn} of ${active.length} checked in` : roomCount(active.length) + " confirmed"}</strong>
        <div aria-hidden>{active.map(room => <i key={room.id} data-tone={state(room, today).tone}/>)}</div>
      </div>
      <span>Due for active rooms <b>{due == null ? "Unavailable" : money(due)}</b></span>
      {onCollect && due != null && <button type="button" onClick={onCollect}><CreditCard size={17} aria-hidden/>Collect for all rooms</button>}
    </div>}
    {onCancel && <button className={styles.cancel} type="button" onClick={onCancel}>Cancel rooms</button>}
    {note && <p className={styles.legend}>{note}</p>}
    {children}
  </section>;
}
