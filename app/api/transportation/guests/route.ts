import { z } from "zod";
import { hotelToday } from "@/lib/booking";
import { canOperateTransportation } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";
import { getHotelTransferLabel } from "@/lib/transportation";
import { guardTransportation, transportationGuardFailed } from "@/lib/transportation-route";

export async function GET(request: Request) {
  const context = await guardTransportation(canOperateTransportation);
  if (transportationGuardFailed(context)) return context;
  const search = z.string().trim().min(2).max(100).safeParse(new URL(request.url).searchParams.get("name"));
  if (!search.success) return publicJson({ error: "Enter at least two characters of the name or room number." }, { status: 400 });

  const { client } = context;
  const pattern = search.data.replace(/[\\%_*]/g, "\\$&");
  const today = hotelToday();
  // A search with a digit is a room number, because guest names have none.
  const byRoom = /\d/.test(search.data);
  const accounts = () => client.from("user_accounts").select("id,name,phone").eq("role", "guest").eq("active", true).eq("account_status", "active");
  const stays = () => client.from("reservations")
    .select("id,user_id,guest_name,confirmation_number,room_number,room_type,check_in,check_out,guests,guest_profile:guests(phone)")
    .in("status", ["confirmed", "checked_in"]).gte("check_out", today).order("check_in").limit(30);

  let guests: { id: string; name: string | null; phone: string | null }[] = [];
  let found;
  if (byRoom) {
    found = await stays().ilike("room_number", `${pattern}%`).not("user_id", "is", null);
    if (found.error) return publicJson({ error: "Unable to find confirmed guest stays." }, { status: 503 });
    if (found.data.length) {
      const owners = await accounts().in("id", [...new Set(found.data.map(stay => stay.user_id))]);
      if (owners.error) return publicJson({ error: "Unable to find guest accounts." }, { status: 503 });
      guests = owners.data;
    }
  } else {
    const named = await accounts().ilike("name", `%${pattern}%`).order("name").limit(25);
    if (named.error) return publicJson({ error: "Unable to find guest accounts." }, { status: 503 });
    guests = named.data;
    if (guests.length) {
      found = await stays().in("user_id", guests.map(guest => guest.id));
      if (found.error) return publicJson({ error: "Unable to find confirmed guest stays." }, { status: 503 });
    }
  }
  const active = new Set(guests.map(guest => guest.id));
  const rows = (found?.data ?? []).filter(stay => active.has(stay.user_id));
  const hotelLabel = await getHotelTransferLabel();
  return publicJson({ hotelLabel, today, data: rows.map(({ user_id, guest_name, guest_profile, ...stay }) => {
    const account = guests.find(guest => guest.id === user_id);
    const guest = (Array.isArray(guest_profile) ? guest_profile[0] : guest_profile) as { phone?: string } | null;
    return { ...stay, passenger: { name: guest_name || account?.name || "", phone: guest?.phone || account?.phone || "" } };
  }) });
}
