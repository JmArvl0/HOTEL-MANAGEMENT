import { z } from "zod";

export const followUpActions = {
  CONTACT_ATTEMPT: "Contact attempted",
  CONTACT_REACHED: "Contact reached",
  ESCALATED: "Escalated",
  RESOLVED: "Resolved",
} as const;

export type FollowUp = {
  event_id: string;
  action: keyof typeof followUpActions;
  recorded_at: string;
  next_follow_up_at: string | null;
};

export type FollowUpHistory = FollowUp & { note: string; staff: string };

export const followUpInput = z.object({
  eventId: z.string().uuid(),
  previousId: z.string().uuid().nullable(),
  leg: z.enum(["OUTBOUND", "RETURN"]),
  action: z.enum(["CONTACT_ATTEMPT", "CONTACT_REACHED", "ESCALATED", "RESOLVED"]),
  note: z.string().trim().min(1).max(1000),
  nextAt: z.string().datetime().nullable(),
}).strict().refine(input => input.action !== "RESOLVED" || (input.nextAt === null && input.previousId !== null));

export function openFollowUp(entry?: FollowUp) {
  return entry && entry.action !== "RESOLVED" ? entry : undefined;
}
