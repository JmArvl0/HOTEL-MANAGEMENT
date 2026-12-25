import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";

/** What a Front Desk booking request ended in. `unknown` may have been saved, so it is looked up before another try. */
export type BookingOutcome =
  | { state: "saved"; row: Record<string, unknown> }
  | { state: "rejected"; code?: string; problem: string }
  | { state: "unknown"; problem: string };
/** What a lookup of an earlier request found. */
export type BookingLookup = { state: "saved"; row: Record<string, unknown> } | { state: "none"; problem: string } | { state: "unknown"; problem: string };

const isBooking = (row: unknown): row is Record<string, unknown> => {
  const booking = row as Record<string, unknown> | null | undefined;
  return typeof booking?.reservation_id === "string" && typeof booking.confirmation_number === "string";
};
const MAYBE_SAVED = "The booking may have been saved. Check this request before continuing.";

/** Sends one booking. The same key goes with every try, so one booking is never made twice. */
export async function createStaffBooking(endpoint: string, payload: object, idempotencyKey: string): Promise<BookingOutcome> {
  try {
    const response = await fetchPublic(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, idempotencyKey }) });
    const body = await readResponse(response);
    if (response.ok && isBooking(body.data)) return { state: "saved", row: body.data };
    if (response.ok || body.outcome === "unknown" || response.status >= 500) return { state: "unknown", problem: MAYBE_SAVED };
    return { state: "rejected", code: body.code, problem: userMessage(body.error, "The booking could not be saved. Review the details and try again.") };
  } catch { return { state: "unknown", problem: MAYBE_SAVED }; }
}

export async function findStaffBooking(endpoint: string, idempotencyKey: string): Promise<BookingLookup> {
  try {
    const response = await fetchPublic(`${endpoint}?requestId=${encodeURIComponent(idempotencyKey)}`, { cache: "no-store" });
    const body = await readResponse(response);
    if (!response.ok) return { state: "unknown", problem: userMessage(body.error, "We couldn't check the earlier booking. Try checking again.") };
    if (isBooking(body.data)) return { state: "saved", row: body.data };
    return body.data === null ? { state: "none", problem: "No saved booking was found. Review the stay before trying again." }
      : { state: "unknown", problem: "The previous request could not be verified. Check the status again." };
  } catch { return { state: "unknown", problem: MAYBE_SAVED }; }
}
