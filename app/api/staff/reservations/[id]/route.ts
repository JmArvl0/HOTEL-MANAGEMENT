import { GROUP_PAYMENT_PENDING_MESSAGE } from "@/lib/error-messages";
import { loadFolioDesk } from "@/lib/folios-read";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { closureReasonGiven, closureReasonText } from "@/lib/reservation-closure";
import{getServerSession}from"next-auth";import{z}from"zod";import{authOptions}from"@/lib/auth";import{canManageReservation,canViewReservationFinancials}from"@/lib/permissions";import{getStaffReservation}from"@/lib/staff-data";import{supabase}from"@/lib/supabase";
const statusSchema=z.object({status:z.enum(["cancelled","no_show"]),reason:z.string().trim().max(500).optional(),reasonCode:z.string().optional()}).refine(v => v.reasonCode ? closureReasonGiven(v.status, v.reasonCode, v.reason) : Boolean(v.reason && v.reason.length >= 3), { message: "Choose a reason and describe it if needed." });
// Match the Manager folio desk. Each write still checks authority in the database.
async function assignedToDayClose(actorId: string) {
  if (!supabase || !actorId) return false;
  try {
    const { data, error } = await supabase.from("hotel_operational_policies")
      .select("day_close_primary_id,day_close_backup_id").eq("key", "default").single();
    return !error && (data?.day_close_primary_id === actorId || data?.day_close_backup_id === actorId);
  } catch {
    return false;
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  const { role, id: actorId } = session.user;
  if (!canViewReservationFinancials(role)) return publicJson({ error: "You don't have permission to perform this action. Ask your system administrator if you need access." }, { status: 403 });
  try {
    const { id } = await params;
    if (new URL(request.url).searchParams.get("view") === "correction") {
      if (role !== "owner" && role !== "manager") return publicJson({ error: "Folio corrections belong to the day-close Manager or the Owner." }, { status: 403 });
      if (!supabase) return publicJson({ error: "Unable to load reservation" }, { status: 503 });
      const { folios, assigned, limit } = await loadFolioDesk(supabase, actorId, id);
      const folio = folios.find(row => row.reservationId === id);
      return folio ? publicJson({ data: { folio, canAdjust: role === "owner" || assigned, limit: role === "owner" ? null : limit } })
        : publicJson({ error: "That reservation has no folio." }, { status: 404 });
    }
    const [record, canAdjust] = await Promise.all([
      getStaffReservation(id, role),
      role === "manager" ? assignedToDayClose(actorId) : role === "owner",
    ]);
    return record ? publicJson({ data: { ...record, canAdjust } }) : publicJson({ error: "Reservation not found" }, { status: 404 });
  } catch {
    return publicJson({ error: "Unable to load reservation" }, { status: 500 });
  }
}
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){const session=await getServerSession(authOptions);if (!session || session.user.disabled || session.user.otpPending)return publicJson({error:"Please sign in to continue."},{status:401});if(!canManageReservation(session.user.role))return publicJson({error:"Only Front Desk can perform this action. Ask Front Desk for help."},{status:403});if(!supabase)return publicJson({error:"This service is temporarily unavailable. Please try again shortly."},{status:503});const parsed=statusSchema.safeParse(await request.json().catch(() => null));if(!parsed.success)return publicJson(validationBody(parsed.error, { error:"A valid status and reason are required." }),{status:400});const id=(await params).id;
const reason = closureReasonText(parsed.data.status, parsed.data.reasonCode, parsed.data.reason);
const result=parsed.data.reasonCode ? await supabase.rpc("hotel_staff_close_reservation", { p_actor:session.user.id,p_reservation_id:id,p_status:parsed.data.status,p_reason_code:parsed.data.reasonCode,p_reason:reason }) : parsed.data.status==="cancelled"?await supabase.rpc("cancel_reservation",{p_reservation_id:id,p_actor_user_id:session.user.id,p_reason:reason}):await supabase.rpc("mark_reservation_no_show",{p_reservation_id:id,p_staff_user_id:session.user.id,p_reason:reason});
if(result.error){const messages:Record<string,string>={GROUP_PAYMENT_PENDING:GROUP_PAYMENT_PENDING_MESSAGE,RESERVATION_NOT_CANCELLABLE:"Only pending or confirmed reservations can be cancelled.",RESERVATION_NOT_NO_SHOW_READY:"Only a confirmed arrival can be marked no-show.",NO_SHOW_CUTOFF_NOT_REACHED:"The configured no-show cutoff has not been reached."};const key=Object.keys(messages).find((value)=>result.error!.message.includes(value));return publicJson({error:key?messages[key]:"Unable to update reservation."},{status:409})}return publicJson({data:result.data??{status:parsed.data.status}})}
