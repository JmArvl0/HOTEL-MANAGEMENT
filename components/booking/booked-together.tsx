import type { ReactNode } from "react";
import type { BookingGroup } from "@/lib/booking-groups";
import { LinkedRooms } from "./linked-rooms";

export function BookedTogether({ group, currentId, note, children }: { group: BookingGroup; currentId?: string; note?: string; children?: ReactNode }) {
  return <LinkedRooms rooms={group.rooms} reference={group.reference} currentId={currentId} note={note}>{children}</LinkedRooms>;
}
