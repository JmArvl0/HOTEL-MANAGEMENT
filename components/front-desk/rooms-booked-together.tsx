import { Layers } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { BookingGroup, GroupReservation } from "@/lib/booking-groups";
import { guestCount, roomCount, sumPesos } from "@/lib/group-booking";
import { deskMoney } from "./desk-finance";
import "./rooms-booked-together.css";

const awaitingArrival = (room: GroupReservation) => ["pending", "confirmed"].includes(room.status);
/** Rooms a desk payment can still be shared across. */
export const payableRooms = (group: BookingGroup) => group.rooms.filter(room => ["confirmed", "checked_in"].includes(room.status) && room.balance > 0);

/** The other rooms of the same booking. Each keeps its own check-in, folio and checkout. */
export function RoomsBookedTogether({ group, currentId, onOpen, onCollect, onCancel }: {
  group: BookingGroup; currentId: string; onOpen: (id: string) => void; onCollect?: () => void; onCancel?: () => void;
}) {
  const payable = payableRooms(group);
  const open = group.rooms.filter(awaitingArrival);
  return <section className="rooms-together" aria-labelledby="rooms-together">
    <header>
      <h3 id="rooms-together"><Layers size={16} aria-hidden="true" /> {roomCount(group.rooms.length)} booked together</h3>
      <p>{group.reference}{payable.length > 0 && ` · ${deskMoney(sumPesos(payable.map(room => room.balance)))} due for all rooms`}</p>
    </header>
    <ol>{group.rooms.map(room => <li key={room.id} aria-current={room.id === currentId ? "true" : undefined}>
      <div>
        <strong>Room {room.position}: {room.roomType}</strong>
        <small>{room.confirmationNumber} · {room.roomNumber ? `Room ${room.roomNumber}` : "Not assigned"} · {guestCount(room.guests)}</small>
      </div>
      <StatusBadge status={room.status} />
      {room.id === currentId ? <span className="rooms-together-here">Open now</span>
        : <button type="button" className="btn btn-soft" aria-label={`Open room ${room.position}, ${room.roomType}`} onClick={() => onOpen(room.id)}>Open booking</button>}
    </li>)}</ol>
    {(onCollect && payable.length > 1 || onCancel && open.length > 1) && <div className="rooms-together-actions">
      {onCollect && payable.length > 1 && <button type="button" className="btn btn-soft" onClick={onCollect}>Collect payment for all rooms</button>}
      {onCancel && open.length > 1 && <button type="button" className="btn btn-soft danger-action" onClick={onCancel}>
        Cancel {open.length === group.rooms.length ? "all" : "the remaining"} {roomCount(open.length)}</button>}
    </div>}
  </section>;
}
