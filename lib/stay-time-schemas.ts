import { z } from "zod";
import { FEE_MODES, OVERSTAY_ACTIONS, STAY_TIME_KINDS } from "@/lib/stay-time";

const minutes = z.number().int().min(0).max(1439).nullable();
const cents = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const percent = z.number().min(0).max(100).refine(cents, "Use at most two decimal places.").nullable();
const reason = z.string().trim().min(3).max(500);
const settingsBase = { kind: z.enum(STAY_TIME_KINDS), expectedVersion: z.number().int().positive(), reason };
export const stayTimeSettingsSchema = z.discriminatedUnion("section", [
  z.object({
    ...settingsBase, section: z.literal("rule"), freeMinutes: minutes, feeMode: z.enum(FEE_MODES).nullable(),
    feeCode: z.string().trim().min(2).max(40).nullable(), postToBill: z.boolean(), turnoverMinutes: minutes, approvalAlwaysRequired: z.boolean(),
    feePercent: percent, feeFirstMinutes: minutes, feeLaterPercent: percent, escalateMinutes: minutes, managerActionMinutes: minutes,
  }).strict(),
  z.object({
    ...settingsBase, section: z.literal("limits"), frontDeskMinutes: minutes, managerMinutes: minutes, managerWaiver: percent,
  }).strict(),
  z.object({
    section: z.literal("cleaning"), roomTypeId: z.string().uuid(), minutes, confirmed: z.boolean(), expectedVersion: z.number().int().min(0), reason,
  }).strict(),
]);

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const stayTimeQuoteSchema = z.object({ kind: z.enum(STAY_TIME_KINDS), time: clock.nullable() });
export const stayTimeRequestSchema = z.object({
  kind: z.enum(STAY_TIME_KINDS), time: clock, guestAnswer: z.enum(["none", "agreed", "declined", "waiver"]),
  quotedFee: z.number().min(0), reason,
  waiverReason: reason.nullable(), waivePercent: percent, idempotencyKey: z.string().uuid(),
}).strict();

// Front Desk records a delay the hotel caused. Managers and the Owner decide on overstays and fees.
export const stayTimeActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("delay"), reservationId: z.string().trim().min(1).max(100), note: reason }).strict(),
  z.object({
    type: z.literal("overstay"), reservationId: z.string().trim().min(1).max(100), dueAt: z.string().datetime({ offset: true }),
    action: z.enum(OVERSTAY_ACTIONS), checkAgainAt: z.string().datetime({ offset: true }).nullable(), note: reason, idempotencyKey: z.string().uuid(),
  }).strict(),
  z.object({
    type: z.literal("fee"), decisionId: z.string().uuid(), action: z.enum(["waive", "charge"]), amount: z.number().positive().refine(cents, "Use at most two decimal places.").nullable(),
    cause: z.enum(["goodwill", "hotel"]).nullable(), reason, idempotencyKey: z.string().uuid(),
  }).strict(),
]);
