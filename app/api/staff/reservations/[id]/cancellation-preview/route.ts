import { z } from "zod";
import { requirePermission } from "@/lib/authorization";
import { loadCancellationPreviews } from "@/lib/cancellation-preview-server";
import { canViewReservationFinancials } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

/** Same read scope as the reservation folio. No policy or money comes from the browser. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requirePermission(canViewReservationFinancials, "Only hotel staff with folio access can review this booking.");
  if (gate.error) return gate.error;
  const { id } = await params;
  const group = new URL(request.url).searchParams.get("groupId");
  const unavailable = () => publicJson({ error: "Unable to load reservation." }, { status: 503 });
  const missing = () => publicJson({ error: "Booking not found." }, { status: 404 });
  if (!id || (group !== null && !z.string().uuid().safeParse(group).success)) return missing();
  if (!supabase) return unavailable();
  try {
    const query = supabase.from("reservations").select("id,check_in,status,operational_policy_snapshot");
    const { data, error } = await (group ? query.eq("booking_group_id", group) : query.eq("id", id));
    if (error) return unavailable();
    if (!data.some(room => room.id === id)) return missing();
    const open = data.filter(room => ["pending", "confirmed"].includes(room.status));
    if (!open.length) return publicJson({ error: "Only pending or confirmed reservations can be cancelled." }, { status: 409 });
    const previews = await loadCancellationPreviews(supabase, open);
    if (!previews) return unavailable();
    return publicJson({ data: previews.map((preview, index) => {
      const room = open[index];
      const cutoff = String(room.operational_policy_snapshot?.noShowCutoffTime || "23:59:00");
      const now = new Intl.DateTimeFormat("en-GB", {
        hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
        timeZone: preview.policy?.hotelTimezone,
      }).format(new Date());
      const cutoffReached = preview.daysBefore < 0 || (preview.daysBefore === 0 && now >= cutoff);
      return { ...preview, id: room.id, cutoff, cutoffReached };
    }) });
  } catch {
    return unavailable();
  }
}
