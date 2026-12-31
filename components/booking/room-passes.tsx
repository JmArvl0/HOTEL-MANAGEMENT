import type { BookingGroup } from "@/lib/booking-groups";
import { LinkedRooms } from "./linked-rooms";
import "./room-passes.css";

/** One arrival pass per confirmed room. Each opens its own page, QR code and bill. */
export function RoomPasses({ rooms, reference }: { rooms: BookingGroup["rooms"]; reference?: string }) {
  return <LinkedRooms rooms={rooms} reference={reference} passes note="Guests can check in separately. Room numbers are confirmed at check-in." />;
}
