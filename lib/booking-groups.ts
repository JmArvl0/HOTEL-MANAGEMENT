import { calculateNights, getOwnedHold } from "@/lib/booking";
import { breakfastLine, parseBreakfast } from "@/lib/breakfast";
import { groupListText, groupQuery, SEVERAL_ROOMS_PATH, sumPesos } from "@/lib/group-booking";
import { bookedPromo } from "@/lib/promo-codes";
import { supabase } from "@/lib/supabase";
import type { StayLine } from "@/components/booking/booking-stay-summary";
import type { GroupStayRoom } from "@/components/booking/group-stay-summary";

type HoldRow = NonNullable<Awaited<ReturnType<typeof getOwnedHold>>>;

/** Every held room of the booking this hold belongs to, in room order. A single room gives null. */
export async function getHeldGroup(hold: HoldRow): Promise<HoldRow[] | null> {
  if (!hold.booking_group_id || !supabase) return null;
  const { data, error } = await supabase.from("booking_holds").select("*")
    .eq("booking_group_id", hold.booking_group_id).eq("user_id", hold.user_id).eq("status", hold.status).order("group_position");
  if (error) throw new Error("Could not load the held rooms.", { cause: error });
  return data?.length ? data : null;
}

const roomLines = (row: { promo_snapshot?: unknown; discount_amount?: unknown; breakfast_snapshot?: unknown }): StayLine[] => {
  const promo = bookedPromo(row);
  return [...breakfastLine(row.breakfast_snapshot), ...(promo ? [{ label: `Promo ${promo.code}`, amount: -promo.discount }] : [])];
};

/** The frozen amounts of a held booking, for the review and payment steps. */
export function heldGroupStay(rooms: HoldRow[]) {
  const lead = rooms[0];
  const total = sumPesos(rooms.map(room => room.total));
  const deposit = sumPesos(rooms.map(room => room.deposit_required));
  const query = groupQuery({ checkIn: lead.check_in, checkOut: lead.check_out }, rooms.map(room => ({
    roomType: room.room_type, roomId: room.selected_room_id, guests: room.guest_count, breakfastOfferId: parseBreakfast(room.breakfast_snapshot)?.offerId,
  })));
  const editing = new URLSearchParams(query);
  editing.set("hold", lead.token);
  return {
    /** The first room carries the requests and the ride, and opens the payment for all rooms. */
    lead, title: groupListText(rooms.map(room => room.room_type)),
    /** Start again after the hold ended, change the rooms while they are held, or edit the details. */
    againHref: `${SEVERAL_ROOMS_PATH}?${query}`, roomsHref: `${SEVERAL_ROOMS_PATH}?${editing}`, detailsHref: `${SEVERAL_ROOMS_PATH}/details?${editing}`,
    checkIn: String(lead.check_in), checkOut: String(lead.check_out), nights: calculateNights(lead.check_in, lead.check_out),
    total, deposit, balance: sumPesos([total, -deposit]),
    rooms: rooms.map((room): GroupStayRoom => ({
      roomType: room.room_type, roomNumber: room.selected_room_number, guests: room.guest_count,
      total: Number(room.total), deposit: Number(room.deposit_required), lines: roomLines(room),
    })),
  };
}

export type GroupReservation = {
  id: string; position: number; confirmationNumber: string; roomType: string; roomNumber: string | null; guests: number;
  checkIn: string; checkOut: string; status: string; guestName: string | null; total: number; paid: number; balance: number; balanceAvailable?: boolean;
  /** This room's share of the one online payment. */
  onlineShare: number;
  /** Where the room is, and whether it is clean and free now. Null until a room number is assigned. */
  floor: number | null; roomReady: boolean | null; photo?: string;
};
export type BookingGroup = { id: string; reference: string; rooms: GroupReservation[] };

/** The rooms booked together with a reservation. Pass the guest to keep it to their own rooms. */
export async function getBookingGroup(groupId: string | null | undefined, userId?: string): Promise<BookingGroup | null> {
  if (!groupId || !supabase) return null;
  let rows = supabase.from("reservations")
    .select("id,group_position,confirmation_number,room_type,room_number,guests,check_in,check_out,status,guest_name,total,deposit,invoices(amount,paid,balance,credit_balance),payments(purpose,gateway_checkout_amount)")
    .eq("booking_group_id", groupId).order("group_position");
  if (userId) rows = rows.eq("user_id", userId);
  const [group, rooms] = await Promise.all([
    supabase.from("booking_groups").select("id,reference").eq("id", groupId).maybeSingle(), rows,
  ]);
  if (group.error || rooms.error) throw new Error("Could not load the rooms booked together.", { cause: group.error ?? rooms.error });
  if (!group.data || !rooms.data?.length) return null;
  const numbers = rooms.data.flatMap(row => row.room_number ? [String(row.room_number)] : []);
  const [placed, photos] = await Promise.all([
    numbers.length ? supabase.from("rooms").select("number,floor,status,housekeeping").in("number", numbers) : null,
    groupRoomPhotos(rooms.data.map(row => row.room_type)),
  ]);
  if (placed?.error) throw new Error("Could not load the rooms booked together.", { cause: placed.error });
  return {
    id: group.data.id, reference: group.data.reference,
    rooms: rooms.data.map(row => {
      const invoice = [row.invoices].flat()[0];
      const room = placed?.data?.find(item => String(item.number) === String(row.room_number));
      const deposit = [row.payments].flat().find(payment => payment?.purpose === "reservation_deposit");
      return {
        id: row.id, position: row.group_position, confirmationNumber: row.confirmation_number ?? row.id, roomType: row.room_type,
        photo: photos[row.room_type]?.find(url => url.trim()),
        roomNumber: row.room_number ? String(row.room_number) : null, guests: Number(row.guests), checkIn: row.check_in, checkOut: row.check_out,
        status: row.status, guestName: row.guest_name, total: Number(invoice?.amount ?? row.total ?? 0),
        paid: sumPesos([invoice?.paid ?? row.deposit, invoice?.credit_balance]), balance: Number(invoice?.balance ?? 0),
        balanceAvailable: invoice?.balance != null && /^\d+(?:\.\d+)?$/.test(String(invoice.balance)),
        onlineShare: Number(deposit?.gateway_checkout_amount ?? 0),
        floor: room?.floor != null ? Number(room.floor) : null, roomReady: room ? room.status === "available" && room.housekeeping === "clean" : null,
      };
    }),
  };
}

/** One managed photo for each room type of a booking. A type without one is left out. */
export async function groupRoomPhotos(roomTypes: readonly string[]) {
  const { data } = supabase ? await supabase.from("room_types").select("name,photo_urls").in("name", [...new Set(roomTypes)]) : { data: null };
  return Object.fromEntries((data ?? []).flatMap(type => Array.isArray(type.photo_urls) && type.photo_urls.length ? [[String(type.name), type.photo_urls.map(String)]] : [])) as Record<string, string[]>;
}
