import { z } from "zod";
import { calendarDate } from "@/lib/input-validation";
import { EVENT_TYPES } from "./events";
import { shiftDate } from "./types";

export const MAX_EVENT_NIGHTS = 30;

export const hotelEventSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(80, "Use 80 characters or fewer."),
  type: z.enum(EVENT_TYPES),
  startDate: calendarDate,
  endDate: calendarDate,
  confirmed: z.boolean(),
  note: z.string().trim().max(200, "Use 200 characters or fewer.").nullish()
}).superRefine((event, context) => {
  if (event.endDate < event.startDate) context.addIssue({ code: "custom", path: ["endDate"], message: "The last day can’t be before the first day." });
  else if (event.endDate > shiftDate(event.startDate, MAX_EVENT_NIGHTS)) context.addIssue({ code: "custom", path: ["endDate"], message: `Keep it within ${MAX_EVENT_NIGHTS} days.` });
});

export const EVENT_ERRORS = {
  EVENT_FORBIDDEN: "Only a Manager or the Owner can change this list.",
  EVENT_NOT_FOUND: "That entry was already removed. Reload the list.",
  EVENT_EXISTS: "The list already has this name on that date.",
  INVALID_EVENT: "Check the name and dates."
};
