import { publicJson } from "@/lib/server-errors";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

const allowed = new Set(["front_desk"]);

type SuggestionRow = {
  room_type_id: string;
  room_type_name: string;
  room_id: string;
  room_number: string;
  floor: number | null;
  ready_now: boolean;
  reserved_type: boolean;
};

// Arrival planning for a confirmed stay: rooms that are sellable for the arrival
// night (full-date eligibility), best match first. `readyNow` is false for a room
// that will still be cleaned before arrival; check-in rechecks physical readiness.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (!allowed.has(session.user.role)) return publicJson({ error: "Only Front Desk can perform this action. Ask Front Desk for help." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });

  const id = (await params).id;
  const { data, error } = await supabase.rpc("front_desk_arrival_room_suggestions", { p_reservation_id: id });
  if (error) return publicJson({ error: "Unable to load arrival room suggestions." }, { status: 500 });

  const rows = (data ?? []) as SuggestionRow[];
  return publicJson({
    data: rows.map((row) => ({
      id: row.room_id,
      number: row.room_number,
      floor: row.floor,
      type: row.room_type_name,
      roomTypeId: row.room_type_id,
      readyNow: row.ready_now,
      reservedType: row.reserved_type,
    })),
  });
}
