import type { z } from "zod";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";

/** 400 response naming each booking field by the input that caused it. */
export function invalidBookingInput(error: z.ZodError, fallback: string) {
  const fields = Object.fromEntries(error.issues.filter(issue => issue.path.length)
    .map(issue => [issue.path.filter(part => typeof part === "string").at(-1), issue.message]));
  return publicJson(validationBody(error, { error: error.issues[0]?.message ?? fallback, fields }), { status: 400 });
}
