import {z} from "zod";
const version=z.number().int().nonnegative();
const key=z.string().uuid();
export const partySchema=z.object({members:z.array(z.object({occupantId:z.string().uuid().optional(),guestId:z.string().min(1).max(60).nullable().optional(),name:z.string().trim().min(2).max(160).optional(),role:z.enum(["primary","accompanying"]),occupantType:z.enum(["adult","child","infant","unknown"]).optional(),dateOfBirth:z.string().date().nullable().optional(),nationality:z.string().trim().min(2).max(100).nullable().optional()}).strict().refine(m=>Boolean(m.guestId||m.name),"Choose an existing guest or enter a full name.")).min(1).max(8),completeRegister:z.boolean(),expectedVersion:version,idempotencyKey:key}).strict().superRefine((value,ctx)=>{
 if(value.members.filter(m=>m.role==="primary").length!==1)ctx.addIssue({code:"custom",message:"Choose exactly one primary staying guest."});
 const ids=value.members.flatMap(m=>m.guestId?[m.guestId]:[]);if(new Set(ids).size!==ids.length)ctx.addIssue({code:"custom",message:"Each guest can appear only once."});
 const occupantIds=value.members.flatMap(m=>m.occupantId?[m.occupantId]:[]);if(new Set(occupantIds).size!==occupantIds.length)ctx.addIssue({code:"custom",message:"Each occupant can appear only once."});
});
export const occupantVerificationSchema=z.object({dateOfBirth:z.string().date().optional(),verifiedAgeYears:z.number().int().min(0).max(120).optional(),nationality:z.string().trim().min(2).max(100).optional(),expectedCheckIn:z.string().date(),expectedVersion:version,idChecked:z.literal(true),idempotencyKey:key}).strict().superRefine((value,ctx)=>{
 if(Boolean(value.dateOfBirth)===Boolean(value.verifiedAgeYears!==undefined))ctx.addIssue({code:"custom",message:"Provide either date of birth or a verified age."});
});
export const occupantPresenceSchema=z.object({action:z.enum(["arrive","depart"]),expectedVersion:version,idempotencyKey:key});
export const occupantPolicySchema=z.object({registerEffectiveFrom:z.string().date().nullable(),ageEffectiveFrom:z.string().date().nullable(),version,reason:z.string().trim().min(3).max(500)}).strict();
export const handoverSchema=z.object({text:z.string().trim().min(3).max(2000),assignedRole:z.enum(["front_desk","housekeeping","maintenance","manager"]),assignedUser:z.string().uuid().optional(),dueAt:z.string().datetime({offset:true}).optional(),reservationId:z.string().min(1).max(60).optional(),roomId:z.string().min(1).max(60).optional(),guestId:z.string().min(1).max(60).optional(),taskId:z.string().min(1).max(60).optional(),status:z.enum(["open","in_progress","resolved"]).default("open"),archived:z.boolean().default(false),expectedVersion:version,idempotencyKey:key});
export const closeDaySchema=z.object({businessDate:z.string().date(),expectedVersion:version,idempotencyKey:key});
export const operatingDayCoverageSchema = z.object({
  primaryId: z.uuid().nullable(),
  backupId: z.uuid().nullable(),
  expectedVersion: version,
  reason: z.string().trim().min(3).max(500),
}).strict().refine(({ primaryId, backupId }) =>
  (primaryId === null && backupId === null) || (primaryId !== null && backupId !== null && primaryId !== backupId),
  "Choose two different Managers, or clear both assignments.",
);
export type OperatingDayCoverage = {
  primaryId: string | null;
  backupId: string | null;
  version: number;
  candidates: { id: string; name: string }[];
};
/** The assigned day-close Managers who can still act: a disabled or moved account no longer counts. */
export function activeCoverage({ primaryId, backupId, candidates }: Pick<OperatingDayCoverage, "primaryId" | "backupId" | "candidates">) {
  const find = (id: string | null) => candidates.find(person => person.id === id) ?? null;
  return { main: find(primaryId), backup: find(backupId), active: [primaryId, backupId].filter(id => find(id)).length, assigned: Boolean(primaryId || backupId) };
}
// The Owner's per-correction limit for the day-close Manager (folio adjustments and
// charge reversals), in pesos with centavo precision. Enforced in the SQL RPCs.
export const correctionLimitSchema = z.object({
  limit: z.number().min(0).max(10000000).refine(value => Number.isInteger(Math.round(value * 100)) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, "Use at most two decimal places."),
  expectedVersion: version,
  reason: z.string().trim().min(3).max(500),
}).strict();
export type ManagerCorrectionLimit = { limit: number | string; version: number };
export const feeSchema=z.object({code:z.string().regex(/^[A-Za-z0-9_-]{2,40}$/),name:z.string().trim().min(2).max(120),unitAmount:z.number().positive().max(10000000),active:z.boolean(),expectedVersion:version});
export const feeChargeSchema=z.object({feeCode:z.string().min(2).max(40),quantity:z.number().int().min(1).max(100),catalogVersion:version,idempotencyKey:key});
export const duplicateReviewSchema=z.object({pairKey:z.string().max(130),decision:z.enum(["dismissed","do_not_merge","needs_identity_review"]),reason:z.string().trim().min(3).max(500)});
export type Occupant={occupantId:string;guestId:string|null;name:string;role:"primary"|"accompanying";occupantType:"adult"|"child"|"infant"|"unknown";dateOfBirth?:string|null;nationality:string|null;idVerified:boolean;ageVerified:boolean;attendanceStatus:"expected"|"present"|"departed"|"unknown"|"removed"};
export type Party={version:number;status:string;capacity:number;declaredCount:number;complete:boolean;primaryGuestId:string|null;primaryGuestName:string|null;registerEffectiveFrom:string|null;ageEffectiveFrom:string|null;checkInDate:string;hotelDate:string;minimumBookingAge:number;primaryAgeIssue:"PARTY_PRIMARY_REQUIRED"|"PRIMARY_AGE_UNVERIFIED"|"PRIMARY_UNDER_MINIMUM_AGE"|null;members:Occupant[]};
export type OccupantPolicy={registerEffectiveFrom:string|null;ageEffectiveFrom:string|null;minimumBookingAge:number;hotelTimezone:string;version:number};
export type Handover={id:string;text:string;status:"open"|"in_progress"|"resolved";archived:boolean;assigned_role:string;assigned_user:string|null;due_at:string|null;reservation_id:string|null;room_id:string|null;guest_id:string|null;task_id:string|null;version:number;updated_at:string};
export type HotelFee={code:string;name:string;unit_amount:number;active:boolean;version:number};
export type Readiness={assessedAt:string;reservationVersion:string;checkIn:string[];checkOut:string[];checkInDate:string;checkOutDate:string;checkInTime:string};

export function arrivalReadinessAction(blockers: readonly string[]): { step: number; label: string } {
  if (blockers.some(code => ["IDENTITY_REQUIRED", "IDENTITY_VERIFICATION_REQUIRED", "GUEST_DETAILS_REQUIRED", "OCCUPANT_REGISTER_REQUIRED", "PARTY_PRIMARY_REQUIRED", "PRIMARY_AGE_UNVERIFIED", "PRIMARY_UNDER_MINIMUM_AGE"].includes(code))) return { step: 0, label: "Review guest ID" };
  if (blockers.some(code => code === "DEPOSIT_VERIFICATION_REQUIRED" || code === "RESERVATION_DEPOSIT_REQUIRED")) return { step: 1, label: "Review deposit" };
  if (blockers.some(code => ["BALANCE_DUE", "FOLIO_REQUIRED", "REMAINING_BALANCE_REQUIRED"].includes(code))) return { step: 1, label: "Review folio" };
  if (blockers.includes("ROOM_REQUIRED")) return { step: 2, label: "Select room" };
  if (blockers.some(code => ["ROOM_NOT_READY", "ROOM_CONFLICT", "ROOM_DISCREPANCY_OPEN", "ROOM_UNDER_MAINTENANCE", "ROOM_ALREADY_ASSIGNED", "ROOM_TYPE_MISMATCH", "ROOM_TYPE_EXCEPTION_ROOM_UNAVAILABLE"].includes(code))) return { step: 2, label: "Review room" };
  return { step: 3, label: blockers.length ? "Review arrival requirements" : "Review and check in" };
}
export type OperatingDay={active:boolean;businessDate:string|null;calendarDate:string;timezone:string;version:number;lagging:boolean};
export type DailyMetrics={date:string;basis:string;capacityBasis:string;bookedNights:number;liveOccupiedRooms:number;capacity:number;serviceableCapacity:number;roomAccrual:number|null;received:number;refunds:number;netReceipts:number;preCutoverPayments:number;assessedCharges:number;cancellationFees?:number;noShowFees?:number;adjustments:number;outstanding:number;missingRates:string[];unreconciledInvoices:string[]};
export type RoomChargePreview={reservationId:string;guest:string|null;room:string|null;roomType:string|null;amount:number|null};
export type NightAudit={active:boolean;canManage:boolean;businessDate:string;calendarDate:string;version:number;assessedAt:string;blockers:{code:string;reservationId?:string}[];warnings:{code:string}[];metrics:DailyMetrics|null;roomCharges?:RoomChargePreview[]|null;recentCloses:{business_date:string;snapshot:DailyMetrics;closed_at:string}[]};
export const readinessLabels:Record<string,string>={BALANCE_DUE:"Clear the folio balance",IDENTITY_REQUIRED:"Verify the required guest identity",OCCUPANT_REGISTER_REQUIRED:"Record and verify every staying guest before check-in",PARTY_PRIMARY_REQUIRED:"Confirm the primary staying guest",PRIMARY_AGE_UNVERIFIED:"Verify the primary guest’s age from ID before check-in",PRIMARY_UNDER_MINIMUM_AGE:"The primary guest does not meet the minimum age",GUEST_DO_NOT_RENT:"Contact Management for reservation review",ROOM_DISCREPANCY_OPEN:"Resolve the room occupancy discrepancy",DEPOSIT_VERIFICATION_REQUIRED:"Check the deposit status in Payment history",FOLIO_REQUIRED:"Resolve the missing folio",ROOM_REQUIRED:"Select a ready room",ROOM_NOT_READY:"Complete room preparation and inspection",ROOM_CONFLICT:"Choose a conflict-free room",ARRIVAL_DATE_WINDOW:"Check the arrival date",EARLY_APPROVAL_REQUIRED:"Wait for the arrival time or obtain early-arrival approval",CONFIRMED_STAY_REQUIRED:"Confirm the reservation",IN_HOUSE_REQUIRED:"Check in the reservation first",ACTIVE_ASSIGNMENT_REQUIRED:"Resolve the active room assignment"};
