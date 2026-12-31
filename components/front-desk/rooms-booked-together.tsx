import type { BookingGroup } from "@/lib/booking-groups";
import { cancellableRooms } from "@/lib/group-booking";
import { LinkedRooms } from "@/components/booking/linked-rooms";

/** Do not quote a partial group balance when an active invoice is missing. */
export const payableRooms = (group: BookingGroup) => {
  const active = group.rooms.filter(room => ["confirmed", "checked_in"].includes(room.status));
  return active.every(room => room.balanceAvailable !== false && Number.isFinite(room.balance))
    ? active.filter(room => room.balance > 0) : [];
};

export function RoomsBookedTogether({ group, currentId, today, onOpen, onCollect, onCancel }: {
  group: BookingGroup; currentId: string; today: string; onOpen: (id: string) => void; onCollect?: () => void; onCancel?: () => void;
}) {
  return <LinkedRooms rooms={group.rooms} reference={group.reference} currentId={currentId} today={today} onOpen={onOpen} operational={!!(onCollect || onCancel)}
    onCollect={payableRooms(group).length > 1 ? onCollect : undefined}
    onCancel={cancellableRooms(group.rooms).length > 1 ? onCancel : undefined} />;
}
