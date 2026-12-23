import { readAllRows } from "@/lib/read-all-rows";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { submitFleetTransportation } from "@/lib/fleet-submission";
import { canOperateTransportation, canViewTransportation } from "@/lib/permissions";
import { hotelToday } from "@/lib/booking";
import { staffFleetSummary } from "@/lib/transportation-monitoring";
import { getTransportVehicleTypes, transportationRequestSchema } from "@/lib/transportation";
import { guardTransportation, transportationGuardFailed } from "@/lib/transportation-route";
export async function GET() {
  const context = await guardTransportation(canViewTransportation);
  if (transportationGuardFailed(context)) return context;
  try {
    const columns = "id,reservation_id,user_id,service_type,pickup_location,dropoff_location,pickup_date,pickup_time,return_location,return_date,return_time,passenger_count,special_instructions,status,driver_name,fare_amount,fare_posted_at,staff_notes,customer_visible_notes,cancellation_reason,reviewed_at,scheduled_at,assigned_at,started_at,completed_at,cancelled_at,version,created_at,updated_at,transport_vehicle_types(name),transport_pickup_profiles(luggage_count,ride_preferences),reservations(confirmation_number,guest_name,check_in,check_out,status),fleet_transport_links(leg,fleet_reference,transportation_follow_up_log(event_id,action,recorded_at,next_follow_up_at),partner_status,needs_review,fleet_transport_outbox(attempts,auto_dispatch,state))";
    const log = { referencedTable: "fleet_transport_links.transportation_follow_up_log" };
    const [data, vehicleTypes] = await Promise.all([
      readAllRows(() => context.client.from("transportation_requests").select(columns)
        .order("recorded_at", { ...log, ascending: false }).order("event_id", log).limit(1, log).order("created_at", { ascending: false })),
      getTransportVehicleTypes(),
    ]);
    const today = hotelToday();
    return publicJson({ data: data.map(({ fleet_transport_links, transport_pickup_profiles, fare_posted_at, ...trip }) => {
      const links = fleet_transport_links ?? [];
      const profile = Array.isArray(transport_pickup_profiles) ? transport_pickup_profiles[0] : transport_pickup_profiles;
      return { ...trip, luggageCount: profile?.luggage_count ?? null, ridePreferences: profile?.ride_preferences ?? [],
        farePosted: Boolean(fare_posted_at), ...staffFleetSummary(trip, links, today) };
    }), vehicleTypes }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "Unable to load transportation requests." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const context = await guardTransportation(canOperateTransportation);
  if (transportationGuardFailed(context)) return context;
  const parsed = transportationRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error), { status: 400 });
  return submitFleetTransportation(context, parsed.data);
}
