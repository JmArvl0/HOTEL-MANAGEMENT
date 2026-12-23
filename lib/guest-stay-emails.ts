/**
 * Guest emails tied to the online booking and checkout lifecycle:
 *
 *  - Booking confirmation: sent once when a Xendit deposit confirms an online
 *    reservation (the webhook calls this after the settlement RPC reports
 *    "confirmed").
 *  - Checkout receipt: sent once after Front Desk checks a guest out and the
 *    folio is fully settled. A folio with an outstanding balance (checkout
 *    exception) is never summarised as paid.
 *
 * Safeguards shared with the other guest emails:
 *  - Idempotent: deliverGuestEmail claims a stable key per reservation, so a
 *    webhook retry, a double-clicked checkout, or a replayed idempotency key
 *    cannot send a second copy.
 *  - Current-state check: the reservation and folio are re-read immediately
 *    before sending; a status that changed since the trigger skips the email.
 *  - Data minimisation: no payment session IDs, Xendit references, gateway
 *    transaction IDs, card or account data, or internal notes are included.
 *  - Never throws: any failure returns an outcome. Email is secondary; the
 *    booking, payment and checkout have already committed.
 *  - Recipient is the reservation's guest_email only, never a value taken
 *    from request input.
 *  - Room imagery: only absolute https photos from the room type are used.
 *    Local paths such as /room-samples cannot load inside an email.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeEmailText, guestEmailHtml, type GuestEmailOptions } from "@/lib/email";
import { deliverGuestEmail } from "@/lib/guest-email-delivery";
import { formatPeso, formatStayDate } from "@/lib/format";
import { guestCount, roomCount, sumPesos } from "@/lib/group-booking";
import { bookedPromo } from "@/lib/promo-codes";
import { roomPhotosFor } from "@/lib/room-images";
import { after } from "next/server";

export type GuestStayEmailOutcome = "sent" | "skipped" | "error";

export interface StayEmailReservation {
  id: string;
  guest_email: string | null;
  guest_name: string | null;
  confirmation_number: string | null;
  room_type: string;
  check_in: string;
  check_out: string;
  guests: number;
  status: string;
  deposit_required: number | string | null;
  operational_policy_snapshot: Record<string, unknown> | null;
  promo_snapshot?: unknown;
  discount_amount?: number | string | null;
  booking_group_id?: string | null;
}

export interface StayEmailFolio {
  amount: number | string | null;
  paid: number | string | null;
  balance: number | string | null;
}

export interface StayEmailMessage {
  subject: string;
  heading: string;
  bodyHtml: string;
  preheader: string;
  /** Booking-page link, present only when APP_BASE_URL is an https origin. */
  ctaUrl?: string;
  ctaLabel?: string;
}

const STAY_COLUMNS = "id,guest_email,guest_name,confirmation_number,room_type,check_in,check_out,guests,status,deposit_required,operational_policy_snapshot,promo_snapshot,discount_amount,booking_group_id";

const policyTime = (snapshot: Record<string, unknown> | null, key: "checkInTime" | "checkOutTime") =>
  typeof snapshot?.[key] === "string" ? (snapshot[key] as string).slice(0, 5) : null;

const greeting = (name: string | null) => (name?.trim() ? `Dear ${escapeEmailText(name.trim())},` : "Dear guest,");

const promoRow = (reservation: StayEmailReservation) => {
  const promo = bookedPromo(reservation);
  return promo ? [detailRow("Promo savings", escapeEmailText(`${formatPeso(promo.discount)} with ${promo.code}`))] : [];
};

const guestsLabel = (guests: number) => `${guests} guest${guests !== 1 ? "s" : ""}`;

/**
 * A room photo that an email client can load. Managed photos win; stock
 * fallbacks are used only when they are absolute https URLs.
 */
export function emailRoomImage(photos: string[] | null | undefined, roomName: string): string | undefined {
  return roomPhotosFor(photos ?? undefined, roomName).find(url => /^https:\/\//.test(url.trim()));
}

const detailRow = (label: string, value: string, last = false) =>
  `<tr>
    <td style="padding:13px 0;${last ? "" : "border-bottom:1px solid #eadfd2;"}font-size:13px;color:#8a7360;width:42%;vertical-align:top">${label}</td>
    <td style="padding:13px 0;${last ? "" : "border-bottom:1px solid #eadfd2;"}font-size:14px;color:#2b1d14;text-align:right;font-weight:600;vertical-align:top">${value}</td>
  </tr>`;

const detailCard = (rows: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f4ee;border-radius:16px;padding:6px 22px;margin:8px 0 0">${rows}</table>`;

const paragraph = (text: string) =>
  `<p style="font-size:15px;line-height:1.7;color:#5c4a3c;margin:0 0 16px">${text}</p>`;

const ctaButton = (url: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 4px"><tr><td style="background:#2b1d14;border-radius:999px">
    <a href="${escapeEmailText(url)}" style="display:inline-block;padding:14px 30px;font-size:14px;font-weight:600;letter-spacing:.02em;color:#f4efe8;text-decoration:none">${escapeEmailText(label)}</a>
  </td></tr></table>`;

/** Link to the reservation page only when the app origin is a real https URL. */
function reservationLink(reservationId: string): { ctaUrl?: string; ctaLabel?: string } {
  const base = (process.env.APP_BASE_URL ?? "").trim().replace(/\/+$/, "");
  return /^https:\/\//.test(base)
    ? { ctaUrl: `${base}/my-reservations/${reservationId}`, ctaLabel: "View your reservation" }
    : {};
}

/** Pure: builds the booking confirmation subject and body. */
export function bookingConfirmationMessage(reservation: StayEmailReservation): StayEmailMessage {
  const checkInTime = policyTime(reservation.operational_policy_snapshot, "checkInTime");
  const checkOutTime = policyTime(reservation.operational_policy_snapshot, "checkOutTime");
  const deposit = Number(reservation.deposit_required ?? 0);
  const rows = [
    detailRow("Confirmation", `<span style="letter-spacing:.04em">${escapeEmailText(reservation.confirmation_number)}</span>`),
    detailRow("Room", escapeEmailText(reservation.room_type)),
    detailRow("Stay", `${formatStayDate(reservation.check_in)} to ${formatStayDate(reservation.check_out)}`),
    detailRow("Guests", escapeEmailText(guestsLabel(reservation.guests))),
    ...(checkInTime ? [detailRow("Check-in from", `${escapeEmailText(checkInTime)} on ${formatStayDate(reservation.check_in)}`)] : []),
    ...(checkOutTime ? [detailRow("Checkout by", `${escapeEmailText(checkOutTime)} on ${formatStayDate(reservation.check_out)}`)] : []),
    ...promoRow(reservation),
    ...(deposit > 0 ? [detailRow("Deposit received", escapeEmailText(formatPeso(deposit)), true)] : []),
  ];
  const bodyHtml = `${paragraph(`${greeting(reservation.guest_name)}`)}
${paragraph("Thank you for choosing Haven. Your deposit has been received and your stay is confirmed. We look forward to welcoming you.")}
${detailCard(rows.join(""))}
${paragraph("<span style=\"font-size:13px;color:#8a7360\">Any remaining balance is settled at checkout. You will receive arrival details the day before you arrive.</span>")}`;
  return {
    subject: "Your Haven booking is confirmed",
    heading: "Your stay is confirmed",
    bodyHtml,
    preheader: `Confirmation ${reservation.confirmation_number ?? ""} · ${formatStayDate(reservation.check_in)} to ${formatStayDate(reservation.check_out)}`,
    ...reservationLink(reservation.id),
  };
}

/** Pure: one confirmation for every room booked together. Each room keeps its own confirmation number. */
export function groupConfirmationMessage(rooms: StayEmailReservation[], reference: string): StayEmailMessage {
  const [lead] = rooms;
  const checkInTime = policyTime(lead.operational_policy_snapshot, "checkInTime");
  const checkOutTime = policyTime(lead.operational_policy_snapshot, "checkOutTime");
  const saved = rooms.flatMap(promoRow);
  const deposit = sumPesos(rooms.map(room => room.deposit_required));
  const rows = [
    detailRow("Booking reference", `<span style="letter-spacing:.04em">${escapeEmailText(reference)}</span>`),
    detailRow("Stay", `${formatStayDate(lead.check_in)} to ${formatStayDate(lead.check_out)}`),
    ...rooms.map((room, index) => detailRow(`Room ${index + 1}`,
      `${escapeEmailText(room.room_type)}<br><span style="font-weight:400">${escapeEmailText(guestCount(room.guests))} · ${escapeEmailText(room.confirmation_number)}</span>`)),
    ...(checkInTime ? [detailRow("Check-in from", `${escapeEmailText(checkInTime)} on ${formatStayDate(lead.check_in)}`)] : []),
    ...(checkOutTime ? [detailRow("Checkout by", `${escapeEmailText(checkOutTime)} on ${formatStayDate(lead.check_out)}`)] : []),
    ...saved,
    ...(deposit > 0 ? [detailRow("Deposit received", escapeEmailText(formatPeso(deposit)), true)] : []),
  ];
  const bodyHtml = `${paragraph(greeting(lead.guest_name))}
${paragraph(`Thank you for choosing Haven. Your payment has been received and your ${roomCount(rooms.length)} are confirmed. We look forward to welcoming you.`)}
${detailCard(rows.join(""))}
${paragraph("<span style=\"font-size:13px;color:#8a7360\">Each room has its own arrival pass and bill in your account. Any remaining balance is settled at checkout.</span>")}`;
  return {
    subject: `Your ${roomCount(rooms.length)} at Haven are confirmed`,
    heading: "Your rooms are confirmed",
    bodyHtml,
    preheader: `${reference} · ${formatStayDate(lead.check_in)} to ${formatStayDate(lead.check_out)}`,
    ...reservationLink(lead.id),
  };
}

/** The confirmed rooms booked together with this one. Null for a single room. */
async function loadConfirmedGroup(client: SupabaseClient, groupId: string) {
  const [group, rooms] = await Promise.all([
    client.from("booking_groups").select("reference").eq("id", groupId).maybeSingle(),
    client.from("reservations").select(STAY_COLUMNS).eq("booking_group_id", groupId).eq("status", "confirmed").order("group_position"),
  ]);
  if (group.error || rooms.error) throw new Error("Could not load the rooms booked together.");
  const booked = rooms.data as unknown as StayEmailReservation[];
  return group.data && booked.length > 1 ? { reference: String(group.data.reference), rooms: booked } : null;
}

/** Pure: builds the checkout receipt subject and body. Only call for a settled folio. */
export function checkoutReceiptMessage(reservation: StayEmailReservation, folio: StayEmailFolio): StayEmailMessage {
  const rows = [
    detailRow("Confirmation", `<span style="letter-spacing:.04em">${escapeEmailText(reservation.confirmation_number)}</span>`),
    detailRow("Room", escapeEmailText(reservation.room_type)),
    detailRow("Stay", `${formatStayDate(reservation.check_in)} to ${formatStayDate(reservation.check_out)}`),
    ...promoRow(reservation),
    detailRow("Folio total", escapeEmailText(formatPeso(Number(folio.amount ?? 0)))),
    detailRow("Paid", escapeEmailText(formatPeso(Number(folio.paid ?? 0)))),
    detailRow("Balance", `<span style="color:#4f6b3a">Settled in full</span>`, true),
  ];
  const bodyHtml = `${paragraph(`${greeting(reservation.guest_name)}`)}
${paragraph("Thank you for staying with us. Your folio is settled, and we hope to welcome you back soon.")}
${detailCard(rows.join(""))}
${paragraph("<span style=\"font-size:13px;color:#8a7360\">Your official receipt is available under Receipts in your account.</span>")}`;
  return {
    subject: "Thank you for your stay — your Haven receipt",
    heading: "Thank you for staying with us",
    bodyHtml,
    preheader: `Your folio is settled · ${reservation.confirmation_number ?? ""}`,
    ...reservationLink(reservation.id),
  };
}

/** Renders the shared envelope with the room image, preheader and optional CTA. */
function renderStayEmail(message: StayEmailMessage, heroImage: string | undefined, roomName: string): string {
  const cta = message.ctaUrl && message.ctaLabel ? ctaButton(message.ctaUrl, message.ctaLabel) : "";
  const options: GuestEmailOptions = { heroImage, heroAlt: roomName, preheader: message.preheader };
  return guestEmailHtml(message.heading, `${message.bodyHtml}${cta}`, options);
}

/** Room photos for the booked room type. A missing row falls back to stock or no image. */
async function loadRoomImage(client: SupabaseClient, roomName: string): Promise<string | undefined> {
  const { data } = await client.from("room_types").select("photo_urls").eq("name", roomName).maybeSingle();
  return emailRoomImage((data as { photo_urls?: string[] } | null)?.photo_urls, roomName);
}

/**
 * Sends the booking confirmation once. Re-reads the reservation and only sends
 * while it is still confirmed with a guest address.
 */
export async function sendBookingConfirmationEmail(client: SupabaseClient, reservationId: string): Promise<GuestStayEmailOutcome> {
  try {
    const { data, error } = await client.from("reservations").select(STAY_COLUMNS).eq("id", reservationId).maybeSingle();
    if (error) return "error";
    const reservation = data as StayEmailReservation | null;
    if (!reservation || reservation.status !== "confirmed" || !reservation.guest_email) return "skipped";
    const group = reservation.booking_group_id ? await loadConfirmedGroup(client, reservation.booking_group_id) : null;
    const message = group ? groupConfirmationMessage(group.rooms, group.reference) : bookingConfirmationMessage(reservation);
    const heroImage = await loadRoomImage(client, reservation.room_type);
    return await deliverGuestEmail(`booking-confirmation:${reservation.id}`,
      { to: reservation.guest_email, subject: message.subject, html: renderStayEmail(message, heroImage, reservation.room_type) });
  } catch {
    return "error";
  }
}

/**
 * Sends the checkout receipt once, only when the reservation is checked out and
 * the folio balance is zero. Anything else is skipped, never sent as "paid".
 */
export async function sendCheckoutReceiptEmail(client: SupabaseClient, reservationId: string): Promise<GuestStayEmailOutcome> {
  try {
    const [stay, invoice] = await Promise.all([
      client.from("reservations").select(STAY_COLUMNS).eq("id", reservationId).maybeSingle(),
      client.from("invoices").select("amount,paid,balance").eq("reservation_id", reservationId).maybeSingle(),
    ]);
    if (stay.error || invoice.error) return "error";
    const reservation = stay.data as StayEmailReservation | null;
    const folio = invoice.data as StayEmailFolio | null;
    if (!reservation || reservation.status !== "checked_out" || !reservation.guest_email) return "skipped";
    if (!folio || Number(folio.balance ?? 0) > 0) return "skipped";
    const message = checkoutReceiptMessage(reservation, folio);
    const heroImage = await loadRoomImage(client, reservation.room_type);
    return await deliverGuestEmail(`checkout-receipt:${reservation.id}`,
      { to: reservation.guest_email, subject: message.subject, html: renderStayEmail(message, heroImage, reservation.room_type) });
  } catch {
    return "error";
  }
}

/**
 * Runs an email task after the response is sent. Scheduling itself must never
 * fail the business operation: outside a request scope `after()` throws, and
 * a thrown error in the webhook would make Xendit retry an already-settled
 * payment.
 */
export function scheduleGuestStayEmail(task: () => Promise<GuestStayEmailOutcome>) {
  try {
    after(() => task().catch(() => "error" as const));
  } catch {
    // No request scope (for example a unit test): email is secondary, so skip.
  }
}
