import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import type { BookingGroup } from "@/lib/booking-groups";
import { guestCount, roomCount } from "@/lib/group-booking";
import "./group-stay.css";

/** The rooms of one booking, each with its own page, pass and bill. */
export function BookedTogether({ group, currentId, note, children }: { group: BookingGroup; currentId?: string; note?: string; children?: ReactNode }) {
  return <section className="booked-together" aria-labelledby="booked-together">
    <header>
      <h2 id="booked-together">{roomCount(group.rooms.length)} booked together</h2>
      <p>Booking <strong>{group.reference}</strong></p>
    </header>
    <ol>{group.rooms.map(room => <li key={room.id}>
      <div>
        <strong>Room {room.position}: {room.roomType}</strong>
        <span>{guestCount(room.guests)} · {room.confirmationNumber}</span>
      </div>
      <StatusBadge status={room.status} size="sm" />
      {room.id === currentId ? <span className="booked-together-current">This room</span>
        : <Link className="btn btn-soft" href={`/my-reservations/${room.id}`} aria-label={`Open room ${room.position}, ${room.roomType}`}>Open <ArrowRight size={15} aria-hidden="true" /></Link>}
    </li>)}</ol>
    {note && <p>{note}</p>}
    {children}
  </section>;
}
