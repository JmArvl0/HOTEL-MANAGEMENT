import { bookingGuestCapacity } from "@/lib/booking";
import { getHomeRooms } from "@/lib/homepage-server";
import { getPublicBookingInformation } from "@/lib/public-booking-information-server";
import type { PublicStay } from "@/lib/stay-label";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import type { WebsiteContent } from "@/lib/website-content";
import { PublicHeader, type PublicPage } from "./public-header";

/** The public header with the hotel's own details. `stay` is for pages that show rooms: null means no dates yet. */
export async function PublicWebsiteNav({ content: supplied, page, stay, results, maxGuests }: {
  content?: WebsiteContent; page?: PublicPage; stay?: PublicStay | null; results?: string; maxGuests?: number;
}) {
  const [content, information, capacity] = await Promise.all([
    supplied ?? getPublishedWebsiteContent().then(website => website.content), getPublicBookingInformation(),
    maxGuests ?? getHomeRooms().then(rooms => bookingGuestCapacity(rooms.content.map(room => ({ maxGuests: room.max_guests })))),
  ]);
  const { amenities, gallery, faq } = content.pageVisibility, { isDemo, contact, identity } = content;
  return <PublicHeader page={page} stay={stay} results={results} name={identity.name} phone={isDemo ? undefined : contact.phone} hours={isDemo ? undefined : contact.frontDeskHours}
    hidden={[!amenities && "amenities", !gallery && "gallery", !faq && "faq"].filter(id => id !== false)} maxGuests={capacity} policy={information.operations} />;
}
