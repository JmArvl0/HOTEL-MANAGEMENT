import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import{z}from"zod";import{canCoordinateOperations}from"@/lib/permissions";import{guardHousekeeping,housekeepingGuardFailed,housekeepingRpcFailure}from"@/lib/housekeeping-route";
const schema=z.object({result:z.enum(["passed","failed"]),reason:z.string().trim().max(1000).optional(),idempotencyKey:z.string().uuid()}).superRefine((value,context)=>{if(value.result==="failed"&&!value.reason)context.addIssue({code:"custom",message:"Please explain why the room did not pass inspection.",path:["reason"]})});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){const context=await guardHousekeeping(canCoordinateOperations);if(housekeepingGuardFailed(context))return context;const parsed=schema.safeParse(await request.json().catch(() => null));if(!parsed.success)return publicJson(validationBody(parsed.error, { error:parsed.error.issues[0]?.message??"Please check the inspection result and notes." }),{status:400});const{data,error}=await context.client.rpc("housekeeping_inspect_task",{p_task_id:(await params).id,p_result:parsed.data.result,p_reason:parsed.data.reason??null,p_idempotency_key:parsed.data.idempotencyKey,p_staff_user_id:context.actorId});if(error)return housekeepingRpcFailure(error,{
  HOUSEKEEPING_INSPECTION_FORBIDDEN: "Only a Manager can pass or fail an inspection.",
  INSPECTION_ALREADY_RECORDED: "This inspection has already been recorded.",
  INSPECTION_STALE: "The room has newer or incomplete cleaning work. Open the latest task before inspecting.",
  ROOM_UNDER_MAINTENANCE: "This room has a serious problem that Maintenance has not cleared, so it cannot pass inspection yet.",
  ROOM_NOT_VACANT_FOR_READINESS: "The room must be vacant before it can become ready.",
  IDEMPOTENCY_CONFLICT: "This inspection attempt was saved with different details. Refresh the task.",
},"Unable to record this inspection.");return publicJson({data})}
