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
      const photo = roomPhotosFor(photos[room.roomType], room.roomType)[0];
      const name = room.roomNumber ? `room ${room.roomNumber}` : `room ${room.position}`;
      return <li key={room.id}>
        <span className="room-pass-photo">{photo && <RoomPhoto src={photo} alt={photos[room.roomType] ? `${room.roomType} room type` : `Illustrative ${room.roomType}`} fill sizes="(max-width: 700px) 112px, 400px" />}</span>
        <div>
          <b><span className="sr-only">Room </span>{room.roomNumber ?? room.position}</b>
          <strong>{room.roomType}</strong>
          <span>{guestCount(room.guests)}{room.floor !== null && `, floor ${room.floor}`}</span>
          <small>{room.confirmationNumber}</small>
        </div>
        <Link href={`/my-reservations/${room.id}`} aria-label={`Open pass for ${name}`}>Open pass <ArrowRight size={16} aria-hidden="true" /></Link>
      </li>;
    })}</ol>
    <p>Each room checks in on its own, so your group does not have to arrive together. Room numbers are confirmed at check-in.</p>
  </section>;
}
