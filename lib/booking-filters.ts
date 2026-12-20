import { z } from "zod";

export const bookingFilters = z.object({
  payment: z.enum(["paid", "partial", "deposit", "unpaid", "credit", "failed", "refunded", "partial_refund"]).optional(),
  roomType: z.string().trim().min(1).max(160).optional(),
  assignment: z.enum(["assigned", "unassigned"]).optional(),
  readiness: z.enum(["ready", "blocked"]).optional(),
  source: z.enum(["Website", "Front Desk", "Walk-In", "Phone", "Direct"]).optional(),
  balance: z.enum(["due", "clear", "credit", "unknown"]).optional(),
});

export type BookingFilters = z.infer<typeof bookingFilters>;
