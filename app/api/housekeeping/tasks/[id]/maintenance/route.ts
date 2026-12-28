import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import{z}from"zod";import{canReportHousekeepingMaintenance}from"@/lib/permissions";import{guardHousekeeping,housekeepingGuardFailed,housekeepingRpcFailure}from"@/lib/housekeeping-route";
import { readRepairJson } from "@/lib/repair-evidence";
import { intakeFields, prepareIntake, recordIntake } from "@/lib/repair-intake";

const schema=z.object({
  category:z.string().trim().min(2).max(100), description:z.string().trim().min(3).max(1000),
  idempotencyKey:z.string().uuid(), ...intakeFields,
});

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  const context=await guardHousekeeping(canReportHousekeepingMaintenance);
  if(housekeepingGuardFailed(context))return context;
  const parsed=schema.safeParse(await readRepairJson(request));
  if(!parsed.success)return publicJson(validationBody(parsed.error, {error:"Check the issue and photo."}),{status:400});
  const intake=await prepareIntake(parsed.data,context.role,true).catch(()=>null);
  if(!intake)return publicJson({error:"Choose a valid repair photo up to 5 MB."},{status:400});
  const {data,error}=await context.client.rpc("housekeeping_report_maintenance",{
    p_task_id:(await params).id,p_category:parsed.data.category,p_description:parsed.data.description,
    p_priority:intake.priority,p_idempotency_key:parsed.data.idempotencyKey,p_staff_user_id:context.actorId
  });
  if(error)return housekeepingRpcFailure(error,{INVALID_MAINTENANCE_REPORT:"Describe the issue."},"Unable to report this maintenance issue.");
  return publicJson({data,...await recordIntake(data,context.actorId,intake)},{status:201});
}
