import { z } from "zod";
import { equipmentKey } from "@/lib/repair-catalog";
import { assess, IMPACT_FLAGS, isEquipment } from "@/lib/repair-priority";
import { prepareRepairPhoto, saveRepairEvidence } from "@/lib/repair-evidence";

export const intakeFields = {
  equipment: z.string().max(48).refine(isEquipment).optional(),
  flags: z.array(z.enum(IMPACT_FLAGS)).max(IMPACT_FLAGS.length).default([]),
  photo: z.string().max(7_000_000).nullish(),
};

type Report = {equipment?:string; flags:string[]; description:string; photo?:string|null; category?:string|null; idempotencyKey:string};
export async function prepareIntake(report:Report,role:string,inRoom:boolean) {
  const {description:issue, flags, idempotencyKey}=report;
  const key=equipmentKey(issue,report.category,report.equipment);
  const rating=assess({issue,flags,key,role,inRoom});
  const photo=report.photo ? await prepareRepairPhoto(report.photo) : null;
  return {equipment:key, issue, flags, idempotencyKey, priority:rating.priority, reason:rating.reason, photo};
}

export async function recordIntake(orderId:string,actorId:string,report:Awaited<ReturnType<typeof prepareIntake>>){
  // The order already exists at this point. Never invite a duplicate report on a partial failure.
  try {
    if(await saveRepairEvidence({orderId,actorId,...report})) return {};
  } catch { /* Keep the new work order and report the partial save. */ }
  return {warning: report.photo ? "The repair was reported, but its photo history could not be confirmed. Check the order before adding the photo again." : "The repair was reported. Its original history could not be confirmed."};
}
