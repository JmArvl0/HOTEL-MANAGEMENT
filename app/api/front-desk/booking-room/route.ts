import { NextResponse } from "next/server";
import { z } from "zod";
import { hotelGuard } from "@/lib/hotel-operations-route";
import { calendarDate } from "@/lib/input-validation";
import { BLOCKING_REPAIR, whyRoomNotReady, type RoomState } from "@/lib/room-readiness";
import { publicJson } from "@/lib/server-errors";

const query = z.object({ room: z.string().trim().min(1).max(20), checkIn: calendarDate, checkOut: calendarDate }).refine(stay => stay.checkOut > stay.checkIn);
const OTHER_ROOMS = 3;

/**
 * Whether one room number can be given to a new booking, and other rooms of its type that can.
 * It only reads. `front_desk_assign_room` checks the same rules again when the room is assigned.
 */
export async function GET(request: Request) {
  const context = await hotelGuard(["front_desk"]);
  if (context instanceof NextResponse) return context;
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return publicJson({ error: "Check the room number and the dates." }, { status: 400 });
  const { room: number, checkIn, checkOut } = parsed.data, db = context.client;
  const failed = () => publicJson({ error: "The room could not be checked. Try again." }, { status: 503 });

  const { data: asked, error } = await db.from("rooms").select("type").eq("number", number).maybeSingle();
  if (error) return failed();
  if (!asked) return publicJson({ data: { room: number, roomType: null, problem: `There is no room ${number}.`, others: [] } });

  const rooms = await db.from("rooms").select("id,number,status,housekeeping,administratively_active").eq("type", asked.type).order("number").returns<(RoomState & { id: string; number: string })[]>();
  if (rooms.error || !rooms.data) return failed();
  const ids = rooms.data.map(room => room.id);
  const [repairs, kept] = await Promise.all([
    db.from("maintenance_orders").select("room_id").in("room_id", ids).in("status", BLOCKING_REPAIR.statuses).in("serviceability_impact", BLOCKING_REPAIR.impacts),
    db.from("reservation_room_assignments").select("room_id").in("room_id", ids).eq("status", "active").lt("check_in", checkOut).gt("check_out", checkIn),
  ]);
  if (repairs.error || kept.error || !repairs.data || !kept.data) return failed();
  const blocked = new Set(repairs.data.map(row => row.room_id)), taken = new Set(kept.data.map(row => row.room_id));
  const why = (room: typeof rooms.data[number]) => taken.has(room.id) ? "is kept for another booking on these dates" : whyRoomNotReady(room, blocked.has(room.id));
  const reason = why(rooms.data.find(room => room.number === number)!);
  return publicJson({ data: {
    room: number, roomType: asked.type, problem: reason ? `Room ${number} ${reason}.` : null,
    others: reason ? rooms.data.filter(room => !why(room)).slice(0, OTHER_ROOMS).map(room => room.number) : [],
  } });
}
