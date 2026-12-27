import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RoomPhoto } from "@/components/booking/room-photo";
import type { BookingGroup } from "@/lib/booking-groups";
import { guestCount } from "@/lib/group-booking";
import { roomPhotosFor } from "@/lib/room-images";
import "./room-passes.css";

/** One arrival pass for each confirmed room. Each opens its own page, QR code and bill. */
export function RoomPasses({ rooms, photos }: { rooms: BookingGroup["rooms"]; photos: Record<string, string[]> }) {
  return <section className="room-passes" aria-labelledby="room-passes">
    <h2 id="room-passes">Your room passes</h2>
    <ol>{rooms.map(room => {
      const managed = photos[room.roomType]?.filter(url => url.trim());
      const photo = roomPhotosFor(managed, room.roomType, { localSamples: true })[0];
      const name = room.roomNumber ? `Room ${room.roomNumber}` : `Room ${room.position} of ${rooms.length}`;
      return <li key={room.id}>
        <span className="room-pass-photo">
          {photo && <RoomPhoto src={photo} alt="" fill sizes="128px" />}
          {photo && !managed?.length && <span className="room-pass-sample">Illustrative</span>}
        </span>
        <div>
          <b>{name}</b>
          <strong>{room.roomType}</strong>
          <span>{guestCount(room.guests)}{room.floor !== null && `, floor ${room.floor}`}</span>
          <small>{room.confirmationNumber}</small>
        </div>
        <Link href={`/my-reservations/${room.id}`} aria-label={`Open pass for ${name.toLowerCase()}`}>Open pass <ArrowRight size={16} aria-hidden="true" /></Link>
      </li>;
    })}</ol>
    <p>Guests can check in separately. Room numbers are confirmed at check-in.</p>
  </section>;
}
