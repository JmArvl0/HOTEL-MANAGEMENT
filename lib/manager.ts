import { supabase } from "@/lib/supabase";
import { canExecuteManagerApproval, canRequestManagerApproval, canReviewManagerApprovals } from "@/lib/permissions";
import type { RecordItem, Role } from "@/lib/types";

export const MANAGER_APPROVAL_TYPES=["room_upgrade","room_type_exception","reservation_modification","early_check_in","late_checkout","guest_compensation","refund_exception","checkout_exception","guest_escalation","stay_extension"] as const;
export const MANAGER_DECISIONS=["approve","reject"] as const;
export const isFinalApproval=(status:string)=>["approved","rejected","cancelled","expired"].includes(status);
export const managerCanReview=(role:Role)=>canReviewManagerApprovals(role);
export const staffCanRequestApproval=(role:Role)=>canRequestManagerApproval(role);

export function frontDeskApprovalScope(userId: string) {
  const guestChangesForExecution = [
    "department.eq.front_desk",
    "request_type.eq.reservation_modification",
    "related_entity_type.eq.reservation_change_request",
    "status.eq.approved",
    "execution_status.eq.awaiting_execution",
  ].join(",");
  return `requested_by.eq.${userId},and(${guestChangesForExecution})`;
}

export async function listManagerApprovals(role:Role,userId:string):Promise<RecordItem[]>{
 if(!supabase || (!canReviewManagerApprovals(role) && !canRequestManagerApproval(role)))return[];
 if (role === "housekeeping" || role === "maintenance") {
   const { data, error } = await supabase.from("manager_approval_requests")
     .select("id,request_type,department,severity,reason,requested_by,requested_at,status,reviewed_at,decision_reason,execution_status,version")
     .eq("requested_by", userId).eq("request_type", "guest_escalation").eq("department", role)
     .order("requested_at", { ascending: false });
   if (error) throw error;
   return (data ?? []) as RecordItem[];
 }
 let query=supabase.from("manager_approval_requests").select("id,request_type,related_entity_type,related_entity_id,reservation_id,guest_request_id,department,severity,reason,requested_action,normal_policy_result,requested_by,requested_at,status,reviewed_by,reviewed_at,decision_reason,execution_status,executed_by,executed_at,version,updated_at,guest_accepted_at,guest_accepted_by,authority_level,owner_escalated_by,owner_escalated_at,owner_escalation_reason,owner_reviewed_by,owner_reviewed_at");
 if (canExecuteManagerApproval(role)) {
   query = query.or(frontDeskApprovalScope(userId));
 } else if (!canReviewManagerApprovals(role)) {
   query = query.eq("requested_by", userId);
 }
 const{data,error}=await query.order("requested_at",{ascending:false});if(error)throw error;
 const rows=(data??[])as RecordItem[];const reservationIds=[...new Set(rows.map(row=>String(row.reservation_id||"")).filter(Boolean))];const userIds=[...new Set(rows.flatMap(row=>[String(row.requested_by||""),String(row.reviewed_by||"")]).filter(Boolean))];
 // The Manager must know the limit before deciding, not after the guest was promised a credit.
 const readLimit=canReviewManagerApprovals(role)&&rows.some(row=>row.request_type==="guest_compensation");
 const[reservations,users,policy]=await Promise.all([reservationIds.length?supabase.from("reservations").select("id,confirmation_number,guest_name,room_type,room_number,check_in,check_out,status,payment_status").in("id",reservationIds):Promise.resolve({data:[]}),userIds.length?supabase.from("user_accounts").select("id,name,role").in("id",userIds):Promise.resolve({data:[]}),readLimit?supabase.from("hotel_operational_policies").select("manager_correction_limit").eq("key","default").single():Promise.resolve({data:null,error:null})]);
 if(policy.error)throw policy.error;
 const limit=policy.data?{manager_limit:Number(policy.data.manager_correction_limit)}:{};
 return rows.map(row=>{const reservation=reservations.data?.find(item=>item.id===row.reservation_id);const requester=users.data?.find(item=>item.id===row.requested_by);const reviewer=users.data?.find(item=>item.id===row.reviewed_by);return{...row,...(row.request_type==="guest_compensation"?limit:{}),reservation_reference:reservation?.confirmation_number??row.reservation_id,guest_name:reservation?.guest_name??null,current_room_type:reservation?.room_type??null,current_room:reservation?.room_number??null,stay_dates:reservation?reservation.check_in+" to "+reservation.check_out:null,reservation_status:reservation?.status??null,requester_name:requester?.name??"Unknown",reviewer_name:reviewer?.name??null,requested_action_summary:JSON.stringify(row.requested_action??{}),policy_summary:JSON.stringify(row.normal_policy_result??{})}})as RecordItem[];
}
