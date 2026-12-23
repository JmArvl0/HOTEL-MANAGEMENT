import "server-only";
import { buildGuestConciergeContext } from "@/lib/ai/guest-concierge";
import { calculateNights, hotelToday } from "@/lib/booking";
import { getGuestBreakfast } from "@/lib/breakfast-server";
import type { ConciergeDesk } from "@/lib/concierge-guide";
import { getCustomerRequests } from "@/lib/customer";
import { displayTime, getOperationalPolicy } from "@/lib/hotel-policy";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";

const FINISHED = new Set(["completed", "cancelled"]);

/** The guest's own stay, open requests and hotel contact. Read-only, and it never calls the AI. */
export async function getConciergeDesk(userId: string, name: string | null): Promise<ConciergeDesk> {
  const [context, policy, website] = await Promise.all([buildGuestConciergeContext(userId), getOperationalPolicy(), getPublishedWebsiteContent()]);
  const { stay } = context, id = stay.reservationId, ready = stay.status === "confirmed" || stay.status === "checked_in";
  // A missing breakfast pass must not hide the rest of the concierge.
  const [breakfast, requests] = id ? await Promise.all([getGuestBreakfast(userId, id).catch(() => null), getCustomerRequests(userId)]) : [null, []];
  const nights = stay.checkIn && stay.checkOut ? calculateNights(stay.checkIn, stay.checkOut) : 0, today = hotelToday(policy.hotelTimezone);
  const meal = breakfast?.snapshot, contact = website.content.contact;
  return {
    name: name?.trim().split(/\s+/)[0] || null,
    stay: id && stay.checkIn && stay.checkOut ? { id, room: stay.roomNumber, type: stay.roomType, status: String(stay.status), checkIn: stay.checkIn, checkOut: stay.checkOut, checkInTime: policy.checkInTime.slice(0, 5), checkOutTime: policy.checkOutTime.slice(0, 5),
      night: stay.status === "checked_in" ? Math.min(nights, Math.max(1, (today > stay.checkIn ? calculateNights(stay.checkIn, today) : 0) + 1)) : 0, nights, ready } : null,
    breakfast: meal && id ? { hours: `${displayTime(meal.start)} to ${displayTime(meal.end)}`, venue: meal.venue, guests: meal.guests, href: `/my-reservations/${id}/breakfast` } : null,
    services: ready ? context.catalog : [],
    requests: requests.filter(item => item.reservation_id === id && !FINISHED.has(item.status) && item.approval_status !== "rejected" && item.approval_status !== "withdrawn")
      .map(item => ({ id: item.id, version: item.version, type: item.request_type, text: item.request, status: item.status, canWithdraw: item.status === "open" && item.approval_status === "pending", at: item.created_at })),
    contact: !website.unavailable && (website.content.isDemo || website.content.clientInformationReviewed) ? { phone: contact.phone, email: contact.email, hours: contact.frontDeskHours, demo: website.content.isDemo } : null,
  };
}
