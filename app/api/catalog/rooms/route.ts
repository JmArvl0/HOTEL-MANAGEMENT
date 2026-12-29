import { readAllRows } from "@/lib/read-all-rows";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import{guardCatalog,adminGuardFailed,adminRpcFailure}from"@/lib/admin-route";
import { createPhysicalRoomSchema } from "@/lib/room-configuration";
import { resolveRoomAmenities } from "@/lib/room-amenities";
// Physical-room roster and creation for Manager and above. Operational state
// (status, housekeeping) is read here for context but is never written: those
// belong to the front-desk, housekeeping, and maintenance workflows.
export async function GET(){
  const c=await guardCatalog();if(adminGuardFailed(c))return c;
  try {
    const [rooms, roomTypes, assignments, reservations, holds] = await Promise.all([
      readAllRows(() => c.client.from("rooms").select("id,number,floor,type,status,housekeeping,wing,administrative_designation,administratively_active,deactivated_at,deactivation_reason,configuration_version,amenity_additions,amenity_exclusions").order("floor",{ascending:true}).order("number",{ascending:true})),
      readAllRows(() => c.client.from("room_types").select("id,name,base_rate,active,archived_at,amenities,badge_color_key,beds,photo_urls").order("name",{ascending:true})),
      readAllRows(() => c.client.from("reservation_room_assignments").select("room_id").eq("status","active")),
      readAllRows(() => c.client.from("reservations").select("room_id").in("status",["pending","confirmed","checked_in"]).not("room_id","is",null)),
      readAllRows(() => c.client.from("booking_holds").select("selected_room_id").in("status",["active","payment_submitted"]).is("reservation_id",null).gt("expires_at",new Date().toISOString()).not("selected_room_id","is",null), "token"),
    ]);
    // An assignment and its reservation can refer to the same stay. Only the lock is significant.
    const protectedIds = new Set([...assignments, ...reservations].map(row => row.room_id));
    for (const hold of holds) protectedIds.add(hold.selected_room_id);
    const standards = new Map(roomTypes.map(type => [type.name, type.amenities]));
    const data = rooms.map(room => ({
      ...room, commitments: Number(protectedIds.has(room.id)),
      amenityDetails: resolveRoomAmenities(standards.get(room.type), room.amenity_additions, room.amenity_exclusions),
    }));
    // The studio needs the catalog cover, not a second request or a gallery per room.
    const summaries = roomTypes.map(({photo_urls, ...type}) => ({
      ...type, cover: photo_urls?.find((url: unknown) => typeof url === "string" && url.trim()) ?? null,
    }));
    return publicJson({data, roomTypes:summaries}, {headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return publicJson({error:"Unable to load the physical room roster."},{status:500});
  }
}
export async function POST(request:Request){
  const c=await guardCatalog();if(adminGuardFailed(c))return c;
  const p=createPhysicalRoomSchema.safeParse(await request.json().catch(()=>null));if(!p.success)return publicJson(validationBody(p.error, { error:p.error.issues[0]?.message??"Enter a valid room number, floor, and room type." }),{status:400});
  const {data,error}=await c.client.rpc("catalog_save_room",{p_room:null,p_body:p.data,p_actor:c.actorId});
  if(error)return adminRpcFailure(error,"Unable to add the physical room.");
  return publicJson({data},{status:201});
}
