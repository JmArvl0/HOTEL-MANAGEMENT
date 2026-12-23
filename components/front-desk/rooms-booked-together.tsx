import { Layers } from "lucide-react";
import type { BookingGroup, GroupReservation } from "@/lib/booking-groups";
import { cancellableRooms, guestCount, roomCount, sumPesos } from "@/lib/group-booking";
import { deskMoney } from "./desk-finance";
import "./rooms-booked-together.css";

/** Rooms a desk payment can still be shared across. */
export const payableRooms = (group: BookingGroup) => group.rooms.filter(room => ["confirmed", "checked_in"].includes(room.status) && room.balance > 0);

const CLOSED: Record<string, string> = { pending: "Awaiting payment", checked_out: "Checked out", cancelled: "Cancelled", no_show: "No-show" };

/** What Front Desk needs to know at this door, from the stay and the room itself. */
function doorState(room: GroupReservation, today: string): { tone: "in" | "ready" | "busy" | "wait"; text: string; action: string } {
  if (room.status === "checked_in") return { tone: "in", text: "Checked in", action: "Open booking" };
  if (room.status !== "confirmed") return { tone: "wait", text: CLOSED[room.status] ?? "Closed", action: "Open booking" };
  if (room.checkIn > today) return { tone: "wait", text: "Arriving later", action: "Open booking" };
  if (!room.roomNumber) return { tone: "busy", text: "Needs a room", action: "Assign a room" };
  return room.roomReady ? { tone: "ready", text: "Ready", action: "Check in" } : { tone: "busy", text: "Not ready yet", action: "Open booking" };
}

/** One door for each room of the same booking. Each keeps its own check-in, folio and checkout. */
export function RoomsBookedTogether({ group, currentId, today, onOpen, onCollect, onCancel }: {
  group: BookingGroup; currentId: string; today: string; onOpen: (id: string) => void; onCollect?: () => void; onCancel?: () => void;
}) {
  const payable = payableRooms(group);
  const arrived = group.rooms.filter(room => room.status === "checked_in").length;
  const canCancel = onCancel && cancellableRooms(group.rooms).length > 1;
  return <section className="rooms-together" aria-labelledby="rooms-together">
    <header>
      <h3 id="rooms-together"><Layers size={16} aria-hidden="true" /> {roomCount(group.rooms.length)} booked together</h3>
      <p>{group.reference}{arrived > 0 && `, ${arrived} of ${roomCount(group.rooms.length)} checked in`}</p>
    </header>
    <ol>{group.rooms.map(room => {
      const { tone, text, action } = doorState(room, today);
      const here = room.id === currentId;
      return <li key={room.id} data-tone={tone} aria-current={here ? "true" : undefined}>
        <p className="rooms-together-door"><b>{room.roomNumber ?? "—"}</b>{room.roomNumber ? "" : <span className="sr-only">No room number yet. </span>}{text}</p>
        <div>
          <strong>Room {room.position}: {room.roomType}</strong>
          <small>{guestCount(room.guests)}</small>
          <small>{room.confirmationNumber}</small>
          <span>{room.balance > 0 ? <><b>{deskMoney(room.balance)}</b> left to pay</> : "Nothing left to pay"}</span>
        </div>
        {here ? <span className="rooms-together-here">Open now</span>
          : <button type="button" className={tone === "ready" ? "btn btn-accent" : "btn btn-soft"} aria-label={`${action}, room ${room.position}, ${room.roomType}`} onClick={() => onOpen(room.id)}>{action}</button>}
      </li>;
    })}</ol>
    <footer>
      <p>Left to pay, all rooms <strong>{deskMoney(sumPesos(payable.map(room => room.balance)))}</strong></p>
      {canCancel && <button type="button" className="btn btn-soft" onClick={onCancel}>Cancel rooms</button>}
      {onCollect && payable.length > 1 && <button type="button" className="btn btn-soft" onClick={onCollect}>Collect for all rooms</button>}
    </footer>
  </section>;
}
