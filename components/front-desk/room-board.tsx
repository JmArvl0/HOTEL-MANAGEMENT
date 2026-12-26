"use client";

import { ArrowUpRight, BedDouble, ChevronDown, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { deskTime } from "@/lib/haven-today";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { HavenEmptyState } from "@/components/ui";
import { groupRoomsByFloor, groupRoomsByType, type RackReservation, type RackRoom, type roomBoardState } from "@/lib/room-rack";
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

function RoomCard({ room, entry, blocked, byFloor, large, actions, onOpen, today }: {
  room: RackRoom; entry: RoomEntry; blocked: boolean; large: boolean; byFloor?: boolean; actions: BoardAction[];
  onOpen: (room: RackRoom, tab?: "housekeeping" | "maintenance") => void; today: string;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);

  const { state, stay, upcoming, linked, next } = entry;
  const reservation = stay ?? upcoming ?? linked;
  const reason = roomReason(room, blocked);
  const maintenance = blocked || ["maintenance", "out_of_service"].includes(room.status);
  const tab = room.administratively_active === false ? undefined : maintenance ? "maintenance" : reason ? "housekeeping" : undefined;
  const floor = `Floor ${room.floor ?? "—"}`;
  const occupancy = { available: "Available", occupied: "Occupied", dirty: dirtyLabel(room), reserved: "Reserved", out_of_service: "Out of service" }[state];
  const guest = reservation?.guest_name || reservation?.confirmation_number;
  const arrivalDue = next && next.check_in.slice(0, 10) <= today;
  const expected = arrivalDue && next.expected_arrival && /^\d{2}:\d{2}/.test(next.expected_arrival)
    ? deskTime(next.expected_arrival) : null;
  const primary: BoardAction = actions.find(action => action.primary) ?? {
    label: tab === "maintenance" ? "View issue" : tab === "housekeeping" ? "Review turnover" : "Room details",
    onSelect: () => onOpen(room, tab),
  };
  const housekeeping = housekeepingLabel(room.housekeeping);
  const extra = next && next.id !== reservation?.id ? next : null;
  const label = `Room ${room.number}, ${floor.toLowerCase()}, ${occupancy}, housekeeping ${housekeeping}${guest ? ", guest " + guest : ""}`;
  return <article className={styles.card} data-variant={large ? "large" : "compact"} data-selected={!!anchor}>
    <button type="button" className={styles.openRoom} aria-label={label} aria-haspopup="dialog" onClick={() => onOpen(room)} />
    <div className={styles.heading}>
      <h3 aria-label={`Room ${room.number}`}>{byFloor ? room.number : "Room " + room.number}</h3>
      <RoomStatus state={state} room={room} />
      <button type="button" aria-label={`Room ${room.number} actions`} aria-haspopup="dialog" aria-expanded={!!anchor}
        className={styles.menu} onClick={e => setAnchor(anchor ? null : e.currentTarget)}><MoreHorizontal size={17} aria-hidden="true" /></button>
    </div>
    {large && <>
      <div className={styles.meta}>
        <RoomTypeBadge name={room.type} colorKey={room.room_type_color} />
        {!byFloor && <span>{floor}{maintenance ? ` · ${reason}` : ""}</span>}
      </div>
      <div className={styles.stay}>
        {reservation ? <>
          <strong>{guest ?? "Guest"}</strong>
          <span>{roomCardStayDates(reservation)}</span>
          {arrivalDue && <span className={styles.due}>{expected ? "Arrival " + expected : "Arrival due"}{reason ? " · Room not ready" : ""}</span>}
          {stay && stay.check_out.slice(0, 10) <= today && <span className={styles.due}>Checkout due</span>}
        </> : <span>{reason || (state === "available" ? "Ready for check-in" : "Review occupancy")}</span>}
        {extra && <span>Next · {extra.guest_name || extra.confirmation_number || "Guest"} · {shortDate.format(new Date(extra.check_in))}</span>}
      </div>
    </>}
    {!large && reservation && <div className={styles.stay}>
      <strong>{guest || "Guest"}</strong>
      <span>{roomCardStayDates(reservation)}</span>
    </div>}
    {(!large && (arrivalDue || stay && stay.check_out.slice(0,10) <= today)) && <span className={styles.due}>{arrivalDue ? "Arrival due" : "Checkout due"}</span>}
    {(large || primary.kind) && <button className={styles.primary} type="button" data-action={primary.kind} onClick={primary.onSelect} aria-label={`${primary.label} · Room ${room.number}`}>
      {primary.label.replace(/…$/, "")}<ArrowUpRight size={15} aria-hidden="true" />
    </button>}
    {anchor && <RoomPopover anchor={anchor} label={`Room ${room.number} — ${occupancy}`} onClose={() => setAnchor(null)}>
      <strong>Room {room.number} · {room.type}</strong>
      <span>{floor} · Housekeeping · {housekeeping}</span>
      {reservation && <span>{guest} · {roomCardStayDates(reservation)} · {reservation.confirmation_number || reservation.id}</span>}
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
  return <section className="board-group" role="listitem" aria-label={`${group.type}, ${group.rooms.length} ${group.rooms.length === 1 ? "room" : "rooms"}`}>
    <header className="board-group-head">
      <button type="button" className="room-group-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
        <ChevronDown size={16} aria-hidden="true" />{group.type}<span>{group.rooms.length}</span>
      </button>
      {board.byFloor ? <span className={styles.occupancy}>{counts.occupied} of {group.rooms.length} occupied</span> : <ul className="board-group-breakdown" aria-label={`${group.type} condition`}>
        {counts.available > 0 && <li className="breakdown-available">{counts.available} ready</li>}
        {counts.occupied > 0 && <li className="breakdown-occupied">{counts.occupied} occupied</li>}
        {counts.dirty > 0 && <li className="breakdown-dirty">{counts.dirty} turnover</li>}
        {counts.reserved > 0 && <li className="breakdown-reserved">{counts.reserved} reserved</li>}
        {counts.out_of_service > 0 && <li className="breakdown-out_of_service">{counts.out_of_service} out of service</li>}
      </ul>}
    </header>
    {!collapsed && <div className={styles.cards} data-layout={board.largeCards ? "large" : "compact"}>
      {group.rooms.map(room => <RoomCard key={room.id} room={room} entry={board.entries.get(room.id)!} today={board.today}
        byFloor={board.byFloor} large={board.largeCards} blocked={board.blockedRoomIds.has(room.id)} onOpen={board.onSelectRoom} actions={board.roomActions(room)} />)}
    </div>}
  </section>;
}

type BoardProps = {
  byFloor?: boolean; rooms: RackRoom[]; today: string; entries: Map<string, RoomEntry>; blockedRoomIds: Set<string>; largeCards: boolean;
  onSelectRoom: (room: RackRoom, tab?: "housekeeping" | "maintenance") => void;
  roomActions: (room: RackRoom) => BoardAction[];
};

export default function RoomBoard({ rooms, ...board }: BoardProps) {
  if (!rooms.length) return <HavenEmptyState icon={<BedDouble size={22} />} title="No rooms match" body="Clear the search or change your filters." />;
  return <div className="board-groups" role="list" aria-label={board.byFloor ? "Rooms by floor" : "Rooms by type"} data-floor={board.byFloor}>
    {(board.byFloor ? groupRoomsByFloor(rooms) : groupRoomsByType(rooms)).map(group => <RoomGroup key={group.type} group={group} {...board} />)}
  </div>;
}
