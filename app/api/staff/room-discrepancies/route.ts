import { NextResponse } from "next/server";
import { hotelGuard, hotelRpc } from "@/lib/hotel-operations-route";
import { readAllRows } from "@/lib/read-all-rows";
import { publicJson } from "@/lib/server-errors";

export async function GET(request: Request) {
  const context = await hotelGuard(["front_desk", "manager", "owner"]);
  if (context instanceof NextResponse) return context;
  // The operations overview only needs the queue. Fetch the directory when
  // staff open Room issues, without joining guests or reading one room at a time.
  if (new URL(request.url).searchParams.get("scope") === "rooms") {
    try {
      const rooms = await readAllRows(() => context.client.from("rooms")
        .select("id,number,floor,type,status,administratively_active").order("floor").order("number"));
      return publicJson({ data: { rooms } });
    } catch {
      return publicJson({ error: "Unable to load the room directory." }, { status: 503 });
    }
  }
  return hotelRpc(context, "hotel_room_discrepancy_list");
}
