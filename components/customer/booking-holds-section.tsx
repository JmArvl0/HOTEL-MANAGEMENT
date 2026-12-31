import { requestLabel } from "@/lib/request-options";
import { groupHeldRooms, groupListText, sumPesos } from "@/lib/group-booking";
import { ActiveBookingHolds, type HoldTicket } from "@/components/customer/active-booking-holds";
import { getActiveGuestHolds } from "@/lib/booking";
import { formatStayRange } from "@/lib/customer";
import { formatHotelDateTime } from "@/lib/format";
import { getOperationalPolicy } from "@/lib/hotel-policy";
import { roomPhotosFor } from "@/lib/room-images";

type Catalog = { name: string; photos: string[] }[];

/** The whole group has one expiry, one resume link and one release action. */
export function holdTickets(holds: Awaited<ReturnType<typeof getActiveGuestHolds>>, timezone: string, catalog: Catalog): HoldTicket[] {
  return groupHeldRooms(holds).map(rooms => {
    const hold = rooms[0];
    const photos = catalog.find(type => type.name === hold.room_type)?.photos;
    return {
      token: hold.token, rooms: rooms.length,
      roomType: groupListText(rooms.map(room => room.room_type)),
      roomNumber: rooms.length === 1 ? hold.selected_room_number : null,
      dates: formatStayRange(hold.check_in, hold.check_out),
      expiresAt: hold.expires_at, expiryLabel: formatHotelDateTime(hold.expires_at, timezone),
      guests: rooms.reduce((sum, room) => sum + Number(room.guest_count), 0),
      total: sumPesos(rooms.map(room => room.total)),
      deposit: sumPesos(rooms.map(room => room.deposit_required)),
      photo: roomPhotosFor(photos, hold.room_type, { localSamples: true })[0],
      illustrativePhoto: !photos?.some(url => url.trim()),
      preferences: [
        ...(Array.isArray(hold.request_options) ? hold.request_options.map((value: string) => requestLabel(value)) : []),
        ...(hold.special_requests ? [String(hold.special_requests)] : []),
        ...(hold.transportation_preferences ? ["Transportation requested"] : []),
      ],
    };
  });
}

export async function BookingHoldsSection({ userId, catalog = [] }: { userId: string; catalog?: Catalog }) {
  const holds = await getActiveGuestHolds(userId);
  if (!holds.length) return null;
  const policy = await getOperationalPolicy();
  return <ActiveBookingHolds holds={holdTickets(holds, policy.hotelTimezone, catalog)} />;
}
