import "server-only";
import { buildGuestConciergeContext } from "@/lib/ai/guest-concierge";
import { calculateNights, hotelToday } from "@/lib/booking";
import { canShowBreakfastPass, getGuestBreakfast } from "@/lib/breakfast-server";
import type { ConciergeDesk } from "@/lib/concierge-guide";
import { getCustomerRequests } from "@/lib/customer";
import { hotelGalleryPhotos } from "@/lib/website-gallery";
import { displayTime } from "@/lib/hotel-policy";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";

const FINISHED = new Set(["completed", "cancelled"]);

/** The guest's own stay, open requests and hotel contact. Read-only, and it never calls the AI. */
export async function getConciergeDesk(userId: string, name: string | null): Promise<ConciergeDesk> {
  const [context, website] = await Promise.all([buildGuestConciergeContext(userId, false), getPublishedWebsiteContent()]);
  const { stay } = context, id = stay.reservationId, ready = stay.status === "confirmed" || stay.status === "checked_in";
  // A missing breakfast pass must not hide the rest of the concierge.
  const [breakfast, requests] = id && ready ? await Promise.all([getGuestBreakfast(userId, id).catch(() => null), getCustomerRequests(userId)]) : [null, []];
  const nights = stay.checkIn && stay.checkOut ? calculateNights(stay.checkIn, stay.checkOut) : 0, today = hotelToday(context.times.timeZone);
  const meal = breakfast?.snapshot, contact = website.content.contact;
  const serving = breakfast && meal && ready ? breakfast.days.find(day =>
    day.allowance > day.used && canShowBreakfastPass(breakfast.stay, day.service_date, meal.timezone, meal.end)) : undefined;
  const content = website.unavailable ? null : website.content;
  const gallery = content?.pageVisibility.gallery ? hotelGalleryPhotos(content, website.images) : [];
  const dining = gallery.find(photo => photo.categories.includes("Dining"));
  const entry = gallery.find(photo => photo.id === "entrance") ?? gallery.find(photo => photo.categories.includes("Exterior"));
  return {
    today, timeZone: context.times.timeZone,
    images: {
      breakfast: dining?.id === "dining" ? "/website-samples/dining/breakfast.png" : dining?.photo.src,
      facilities: gallery.find(photo => photo.categories.includes("Amenities"))?.photo.src,
      arrival: entry?.photo.src,
    },
    facilities: content?.amenities.filter(item => item.enabled).map(item => item.name),
    name: name?.trim().split(/\s+/)[0] || null,
    stay: id && stay.checkIn && stay.checkOut ? { id, reference: breakfast?.stay.confirmation_number ?? undefined, room: stay.status === "checked_in" ? stay.roomNumber : null, type: stay.roomType, status: String(stay.status), checkIn: stay.checkIn, checkOut: stay.checkOut, checkInTime: context.times.checkIn.slice(0, 5), checkOutTime: context.times.checkOut.slice(0, 5),
      night: stay.status === "checked_in" ? Math.min(nights, Math.max(1, (today > stay.checkIn ? calculateNights(stay.checkIn, today) : 0) + 1)) : 0, nights, ready } : null,
    breakfast: ready && meal && id ? { hours: `${displayTime(meal.start)} to ${displayTime(meal.end)}`, venue: meal.venue, guests: meal.guests, date: serving?.service_date, remaining: serving ? serving.allowance - serving.used : undefined,
      href: `/my-reservations/${encodeURIComponent(id)}/breakfast${serving ? `?date=${serving.service_date}` : ""}` } : null,
    services: ready ? context.catalog : [],
    requests: requests.filter(item => item.reservation_id === id && !FINISHED.has(item.status) && item.approval_status !== "rejected" && item.approval_status !== "withdrawn")
      .map(item => ({ id: item.id, version: item.version, type: item.request_type, text: item.request, requestedCheckOut: typeof item.requested_check_out === "string" ? item.requested_check_out : undefined, status: item.status, canWithdraw: item.status === "open" && item.approval_status === "pending", at: item.created_at })),
    contact: !website.unavailable && (website.content.isDemo || website.content.clientInformationReviewed) ? { phone: contact.phone, email: contact.email, hours: contact.frontDeskHours, demo: website.content.isDemo } : null,
  };
}
