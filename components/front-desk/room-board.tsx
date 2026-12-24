"use client";

import { BedDouble, ChevronDown, MoreHorizontal } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { HavenEmptyState } from "@/components/ui";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import { groupRoomsByType, type RackReservation, type RackRoom, type roomBoardState } from "@/lib/room-rack";
import { dirtyLabel, housekeepingLabel, RoomPopover, roomReason, RoomStatus } from "./room-presentation";
import styles from "./room-board.module.css";

export type BoardAction = {
  label: string;
  hint?: string;
  onSelect: () => void;
  primary?: boolean;
  kind?: "check-in" | "check-out";
};
type BoardState = ReturnType<typeof roomBoardState>;
type RoomEntry = BoardState & { linked?: RackReservation | null; next?: RackReservation };

const stayDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

export function roomCardStayDates(stay: RackReservation): string {
  const start = new Date(stay.check_in.slice(0, 10));
  const end = new Date(stay.check_out.slice(0, 10));
  if (!Number.isFinite(+start) || !Number.isFinite(+end) || end < start) return "Stay dates unavailable";
  return stayDate.formatRange(start, end);
}

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function RoomCard({ room, entry, blocked, large, actions, onOpen, today }: {
  room: RackRoom; entry: RoomEntry; blocked: boolean; large: boolean; actions: BoardAction[];
  onOpen: (room: RackRoom, tab?: "housekeeping" | "maintenance") => void; today: string;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [failedImage, setFailedImage] = useState("");

  const { state, stay, upcoming, linked, next } = entry;
  const reservation = stay ?? upcoming ?? linked;
  const reason = roomReason(room, blocked);
  const maintenance = blocked || ["maintenance", "out_of_service"].includes(room.status);
  const tab = room.administratively_active === false ? undefined : maintenance ? "maintenance" : reason ? "housekeeping" : undefined;
  const floor = `Floor ${room.floor ?? "—"}`;
  const occupancy = { available: "Available", occupied: "Occupied", dirty: dirtyLabel(room), reserved: "Reserved", out_of_service: "Out of service" }[state];
  const guest = reservation?.guest_name || reservation?.confirmation_number;
  const arrivalDue = next && next.check_in.slice(0, 10) <= today;
  const primary: BoardAction = actions.find(action => action.primary) ?? {
    label: tab === "maintenance" ? "View issue" : tab === "housekeeping" ? "Review turnover" : "Room details",
    onSelect: () => onOpen(room, tab),
  };
  const photo = room.room_type_photo_url;
  const housekeeping = housekeepingLabel(room.housekeeping);
  const extra = next && next.id !== reservation?.id ? next : null;
  const label = `Room ${room.number}, ${floor.toLowerCase()}, ${occupancy}, housekeeping ${housekeeping}${guest ? ", guest " + guest : ""}`;
  return <article className={styles.card} data-variant={large ? "large" : "compact"} data-selected={!!anchor}>
    <button type="button" className={styles.openRoom} aria-label={label} aria-haspopup="dialog" onClick={() => onOpen(room)} />
    <div className={styles.heading}>
      <h3>Room {room.number}</h3>
      <button type="button" aria-label={`Room ${room.number} actions`} aria-haspopup="dialog" aria-expanded={!!anchor}
        className={styles.menu} onClick={e => setAnchor(anchor ? null : e.currentTarget)}><MoreHorizontal size={18} aria-hidden="true" /></button>
    </div>
    <div className={styles.meta}>
      <RoomTypeBadge name={room.type} colorKey={room.room_type_color} />
      <span>{floor}{maintenance ? ` · ${reason}` : ""}</span>
    </div>
    {large && photo && photo !== failedImage && <div className={styles.photo}>
      <Image fill src={photo} alt={`${room.type} room interior`} sizes="360px" unoptimized={roomPhotoNeedsDirectUrl(photo)} onError={() => setFailedImage(photo)} />
    </div>}
    <div className={styles.status}><RoomStatus state={state} room={room} />
      {!maintenance && reason && reason !== "Inactive inventory" && <span>{reason}</span>}
    </div>
    <div className={styles.stay}>
      {reservation ? <>
        <strong>{guest ?? "Guest"}</strong>
        {arrivalDue && <span className={styles.due}>Arrival due{reason ? " · Room not ready" : ""}</span>}
        {stay && stay.check_out.slice(0, 10) <= today && <span className={styles.due}>Checkout due</span>}
        <span>{roomCardStayDates(reservation)}</span>
      </> : state === "available" ? <span>Ready for check-in</span> : !reason && <span>Review occupancy</span>}
    </div>
    {large && <dl className={styles.facts}>
      <div><dt>Housekeeping</dt><dd>{housekeeping}</dd></div>
      {reservation?.confirmation_number && <div><dt>Booking</dt><dd>{reservation.confirmation_number}</dd></div>}
      {stay && <div><dt>Checkout</dt><dd>{shortDate.format(new Date(stay.check_out))}</dd></div>}
      <div><dt>Next arrival</dt><dd>{next ? <>{extra && `${extra.guest_name || extra.confirmation_number || "Guest"} · `}{shortDate.format(new Date(next.check_in))}</> : "None in view"}</dd></div>
    </dl>}
    <button className={styles.primary} type="button" data-action={primary.kind} onClick={primary.onSelect} aria-label={`${primary.label} · Room ${room.number}`}>
      {primary.label.replace(/…$/, "")}
    </button>
    {anchor && <RoomPopover anchor={anchor} label={`Room ${room.number} — ${occupancy}`} onClose={() => setAnchor(null)}>
      <strong>Room {room.number}</strong>
      {[{ label: "Room details", onSelect: () => onOpen(room) }, ...actions].map(action =>
        <button key={action.label} type="button" onClick={() => { setAnchor(null); anchor.focus(); action.onSelect(); }}>
          {action.label}{action.hint && <small>{action.hint}</small>}
        </button>)}
    </RoomPopover>}
  </article>;
}

function RoomGroup({ group, ...board }: Omit<BoardProps, "rooms"> & { group: ReturnType<typeof groupRoomsByType>[number] }) {
  const [collapsed, setCollapsed] = useState(false);
  const counts = { available: 0, occupied: 0, dirty: 0, reserved: 0, out_of_service: 0 };
  for (const room of group.rooms) counts[board.entries.get(room.id)!.state]++;
  return <section className="board-group" role="listitem" aria-label={`${group.type}, ${group.rooms.length} rooms`}>
    <header className="board-group-head">
      <button type="button" className="room-group-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
        <ChevronDown size={16} aria-hidden="true" />{group.type}<span>{group.rooms.length}</span>
      </button>
      <ul className="board-group-breakdown" aria-label={`${group.type} condition`}>
        {counts.available > 0 && <li className="breakdown-available">{counts.available} ready</li>}
        {counts.occupied > 0 && <li className="breakdown-occupied">{counts.occupied} occupied</li>}
        {counts.dirty > 0 && <li className="breakdown-dirty">{counts.dirty} turnover</li>}
        {counts.reserved > 0 && <li className="breakdown-reserved">{counts.reserved} reserved</li>}
        {counts.out_of_service > 0 && <li className="breakdown-out_of_service">{counts.out_of_service} out of service</li>}
      </ul>
    </header>
    {!collapsed && <div className={styles.cards} data-layout={board.largeCards ? "large" : "compact"}>
      {group.rooms.map(room => <RoomCard key={room.id} room={room} entry={board.entries.get(room.id)!} today={board.today}
        large={board.largeCards} blocked={board.blockedRoomIds.has(room.id)} onOpen={board.onSelectRoom} actions={board.roomActions(room)} />)}
    </div>}
  </section>;
}

type BoardProps = {
  rooms: RackRoom[]; today: string; entries: Map<string, RoomEntry>; blockedRoomIds: Set<string>; largeCards: boolean;
  onSelectRoom: (room: RackRoom, tab?: "housekeeping" | "maintenance") => void;
  roomActions: (room: RackRoom) => BoardAction[];
};

export default function RoomBoard({ rooms, ...board }: BoardProps) {
  if (!rooms.length) return <HavenEmptyState icon={<BedDouble size={22} />} title="No rooms match" body="Clear the search or change your filters." />;
  return <div className="board-groups" role="list" aria-label="Rooms by type">
    {groupRoomsByType(rooms).map(group => <RoomGroup key={group.type} group={group} {...board} />)}
  </div>;
}
