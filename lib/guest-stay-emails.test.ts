import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const { deliverGuestEmail } = vi.hoisted(() => ({ deliverGuestEmail: vi.fn() }));
vi.mock("@/lib/guest-email-delivery", () => ({ deliverGuestEmail }));

import { bookingConfirmationMessage, checkoutReceiptMessage, sendBookingConfirmationEmail, sendCheckoutReceiptEmail, type StayEmailReservation } from "@/lib/guest-stay-emails";

const stay: StayEmailReservation = {
  id: "11111111-1111-4111-8111-111111111111",
  guest_email: "fixture-guest@example.invalid",
  guest_name: "Ana <script>",
  confirmation_number: "HVN-FIXTURE-1",
  room_type: "Deluxe King",
  check_in: "2026-12-20",
  check_out: "2026-12-22",
  guests: 2,
  status: "confirmed",
  deposit_required: 1500,
  operational_policy_snapshot: { checkInTime: "14:00:00", checkOutTime: "12:00:00" },
};

/** Minimal chainable fake of the PostgREST builder used by the module. */
function fakeClient(tables: Record<string, { data: unknown; error?: unknown }>) {
  const builder = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq"]) chain[method] = () => chain;
    chain.maybeSingle = async () => ({ data: tables[table]?.data ?? null, error: tables[table]?.error ?? null });
    return chain;
  };
  return { from: builder } as unknown as SupabaseClient;
}

beforeEach(() => {
  deliverGuestEmail.mockReset();
  deliverGuestEmail.mockResolvedValue("sent");
});

it("builds the booking confirmation without payment references and escapes guest names", () => {
  const message = bookingConfirmationMessage(stay);
  expect(message.subject).toBe("Your Haven booking is confirmed");
  expect(message.bodyHtml).toContain("HVN-FIXTURE-1");
  expect(message.bodyHtml).toContain("Check-in from");
  expect(message.bodyHtml).toContain("14:00");
  expect(message.bodyHtml).toContain("Ana &lt;script&gt;");
  expect(message.bodyHtml).not.toContain("<script>");
  expect(message.bodyHtml).not.toMatch(/xendit|py-|payment_session|gateway/i);
});

it("omits check-in and deposit lines rather than inventing values", () => {
  const message = bookingConfirmationMessage({ ...stay, guest_name: null, deposit_required: 0, operational_policy_snapshot: null });
  expect(message.bodyHtml).toContain("Dear guest,");
  expect(message.bodyHtml).not.toContain("Check-in from");
  expect(message.bodyHtml).not.toContain("Deposit received");
});

it("sends the booking confirmation once to the reservation's guest address with a stable key", async () => {
  const client = fakeClient({ reservations: { data: stay } });
  expect(await sendBookingConfirmationEmail(client, stay.id)).toBe("sent");
  expect(deliverGuestEmail).toHaveBeenCalledWith(`booking-confirmation:${stay.id}`, expect.objectContaining({
    to: stay.guest_email,
    subject: "Your Haven booking is confirmed",
  }));
});

it("does not send a booking confirmation when the reservation is no longer confirmed or has no address", async () => {
  expect(await sendBookingConfirmationEmail(fakeClient({ reservations: { data: { ...stay, status: "cancelled" } } }), stay.id)).toBe("skipped");
  expect(await sendBookingConfirmationEmail(fakeClient({ reservations: { data: { ...stay, guest_email: null } } }), stay.id)).toBe("skipped");
  expect(await sendBookingConfirmationEmail(fakeClient({ reservations: { data: null } }), stay.id)).toBe("skipped");
  expect(deliverGuestEmail).not.toHaveBeenCalled();
});

it("never throws into the payment webhook when the database read fails", async () => {
  expect(await sendBookingConfirmationEmail(fakeClient({ reservations: { data: null, error: { message: "down" } } }), stay.id)).toBe("error");
  const broken = { from: () => { throw new Error("connection lost"); } } as unknown as SupabaseClient;
  expect(await sendBookingConfirmationEmail(broken, stay.id)).toBe("error");
  expect(deliverGuestEmail).not.toHaveBeenCalled();
});

it("sends the checkout receipt only for a checked-out stay with a settled folio", async () => {
  const checkedOut = { ...stay, status: "checked_out" };
  const settled = { amount: "3000", paid: "3000", balance: "0" };
  expect(await sendCheckoutReceiptEmail(fakeClient({ reservations: { data: checkedOut }, invoices: { data: settled } }), stay.id)).toBe("sent");
  expect(deliverGuestEmail).toHaveBeenCalledWith(`checkout-receipt:${stay.id}`, expect.objectContaining({
    to: stay.guest_email,
    subject: "Thank you for your stay — your Haven receipt",
  }));
});

it("never summarises an unsettled folio as paid", async () => {
  const checkedOut = { ...stay, status: "checked_out" };
  expect(await sendCheckoutReceiptEmail(fakeClient({ reservations: { data: checkedOut }, invoices: { data: { amount: "3000", paid: "1500", balance: "1500" } } }), stay.id)).toBe("skipped");
  expect(await sendCheckoutReceiptEmail(fakeClient({ reservations: { data: stay }, invoices: { data: { amount: "3000", paid: "3000", balance: "0" } } }), stay.id)).toBe("skipped");
  expect(await sendCheckoutReceiptEmail(fakeClient({ reservations: { data: { ...stay, status: "checked_out" } }, invoices: { data: null } }), stay.id)).toBe("skipped");
  expect(deliverGuestEmail).not.toHaveBeenCalled();
});

it("checkout receipt body shows the folio figures and no internal identifiers", () => {
  const message = checkoutReceiptMessage({ ...stay, status: "checked_out" }, { amount: "3000", paid: "3000", balance: "0" });
  expect(message.bodyHtml).toContain("Settled in full");
  expect(message.bodyHtml).toContain("HVN-FIXTURE-1");
  expect(message.bodyHtml).not.toMatch(/invoice|payment_id|reservation_id|gateway|uuid/i);
});

it("scheduling outside a request scope never throws into the business operation", async () => {
  const { scheduleGuestStayEmail } = await import("@/lib/guest-stay-emails");
  expect(() => scheduleGuestStayEmail(async () => "sent")).not.toThrow();
});

it("uses only absolute https room photos, never local sample paths", async () => {
  const { emailRoomImage } = await import("@/lib/guest-stay-emails");
  expect(emailRoomImage(["https://cdn.example.invalid/room.webp"], "Deluxe King")).toBe("https://cdn.example.invalid/room.webp");
  expect(emailRoomImage(["/room-samples/deluxe-king-room.webp"], "Deluxe King")).toBeUndefined();
  expect(emailRoomImage([], "Deluxe King")).toBeUndefined();
});

it("renders the hero image and CTA only for https sources", async () => {
  const { guestEmailHtml } = await import("@/lib/email");
  const withHero = guestEmailHtml("Heading", "<p>Body</p>", { heroImage: "https://cdn.example.invalid/a.webp?w=1&q=2", heroAlt: "Room" });
  expect(withHero).toContain('src="https://cdn.example.invalid/a.webp?w=1&amp;q=2"');
  const localHero = guestEmailHtml("Heading", "<p>Body</p>", { heroImage: "/room-samples/x.webp" });
  expect(localHero).not.toContain("<img");
});
