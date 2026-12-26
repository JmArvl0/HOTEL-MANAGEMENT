import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { calendarDate, numericInput } from "@/lib/input-validation";
import { getServerSession } from "next-auth";

import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { readAllRows } from "@/lib/read-all-rows";
import { getBookingTimezone, hotelToday } from "@/lib/booking";
import { supabase } from "@/lib/supabase";
import { maintenanceBlockedRoomIds } from "@/lib/room-rack";

const allowed = new Set(["front_desk", "manager", "owner"]);

const query = z.object({
  from: calendarDate.optional(),
  days: numericInput(z.number().int().min(1).max(14)).default(7),
});

/**
 * Front Office rack snapshot — one batched read-only payload for the fused
 * Room Reservations view (front_desk operates, manager/owner oversee):
 * room inventory with readiness, reservations overlapping the window, and
 * the unassigned-arrivals queue. All writes still
 * go through the existing assign / check-in / prioritize routes and RPCs.
 */
export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (!allowed.has(session.user.role)) return publicJson({ error: "Front Office access required." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });

  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Invalid date window." }), { status: 400 });
  const from = parsed.data.from ?? hotelToday(await getBookingTimezone());
  const toDate = new Date(`${from}T00:00:00Z`);
  toDate.setUTCDate(toDate.getUTCDate() + parsed.data.days);
  const to = toDate.toISOString().slice(0, 10);
  // The guest and folio stay actionable on departure day. Room assignments
  // still cover only booked nights, excluding the checkout date.
  const stayFilter = `check_out.gt.${from},and(status.eq.checked_in,check_out.eq.${from})`;

  try {
  const [rooms, reservations, invoices, types, orders, assignments] = await Promise.all([
    readAllRows(() => supabase!
      .from("rooms")
      .select("id,number,floor,wing,type,status,housekeeping,administratively_active")
      .order("floor", { ascending: true })
      .order("number", { ascending: true })),
    readAllRows(() => supabase!
      .from("reservations")
      .select("id,confirmation_number,guest_name,room_type,room_id,room_number,check_in,check_out,expected_arrival,status,payment_status,identity_status,source,total")
      .lt("check_in", to)
      .or(stayFilter)
      .not("status", "in", "(cancelled,no_show)")
      .order("check_in", { ascending: true })),
    readAllRows(() => supabase!.from("invoices").select("reservation_id,balance,reservations!inner(id)")
      .lt("reservations.check_in", to)
      .or(stayFilter, { referencedTable: "reservations" })
      .not("reservations.status", "in", "(cancelled,no_show)")),
    readAllRows(() => supabase!.from("room_types").select("name,badge_color_key,photo_urls")),
    readAllRows(() => supabase!.from("maintenance_orders").select("room_id,room_number,status,serviceability_impact").in("status", ["open", "assigned", "in_progress", "waiting_parts", "deferred"]).in("serviceability_impact", ["blocked", "out_of_service"])),
    readAllRows(() => supabase!.from("reservation_room_assignments").select("id,reservation_id,room_id,check_in,check_out,effective_from,effective_to,status").lt("check_in",to).gt("check_out",from)),
  ]);

  const roomTypes = new Map(types.map((type) => [type.name, type]));

  const balances = new Map(
    ((invoices ?? []) as { reservation_id: string; balance: number | string }[]).map((row) => [
      row.reservation_id,
      Number(row.balance ?? 0),
    ])
  );

  const blockedRoomIds = [...maintenanceBlockedRoomIds(((orders ?? []) as Record<string, unknown>[]).map((row) => ({ room_id: row.room_id, room_number: row.room_number, status: row.status, serviceability_impact: row.serviceability_impact })), ((rooms ?? []) as Record<string, unknown>[]).map((row) => ({ id: String(row.id), number: row.number })))];  return publicJson({
    data: {
      from,
      assignments,
      blockedRoomIds,
      days: parsed.data.days,
      rooms: rooms.map((row) => {
        const type = roomTypes.get(row.type);
        return {
          ...row,
          room_type_color: type?.badge_color_key ?? null,
          room_type_photo_url: type?.photo_urls?.find((url: unknown) => typeof url === "string" && url.trim())?.trim() ?? null,
        };
      }),
      reservations: ((reservations ?? []) as Record<string, unknown>[]).map((row) => ({
        ...row,
        folio_balance: balances.get(String(row.id)) ?? null,
      })),
    },
  });
  } catch {
    return publicJson({ error: "Room availability is temporarily unavailable." }, { status: 503 });
  }
}
