import { getPublicBookingInformation } from "@/lib/public-booking-information-server";
import { BookingPolicyPage } from "@/components/landing/booking-policy-page";
import { PublicWebsiteNav } from "@/components/landing/public-website-nav";
import { getHomeRooms } from "@/lib/homepage-server";
import { hotelGalleryPhotos } from "@/lib/website-gallery";
import { websitePhoto } from "@/lib/website-media";
import Link from "next/link";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
export const metadata = { title: "Deposit, cancellation & arrival policy" };
export const revalidate = 300;
export default async function PolicyPage() {
  const [information, { content, images }, rooms] = await Promise.all([
    getPublicBookingInformation(),
    getPublishedWebsiteContent(),
    getHomeRooms(),
  ]);
  const gallery = content.pageVisibility.gallery ? hotelGalleryPhotos(content, images) : [];
  const hero = websitePhoto(content.media.heroImageKey, images)?.src;
  const room = gallery.find(item => item.categories.includes("Rooms"))?.photo.src;
  const entrance = gallery.find(item => item.categories.includes("Shared Spaces"))?.photo.src;
  const rates = rooms.content.map(({ id, name, base_rate, max_guests }) => ({
    id, name, rate: Number(base_rate), capacity: max_guests,
  }));
  return <main className="landing coastal-landing hotel-public hotel-booking-policy">
    <PublicWebsiteNav page="policy" content={content} />
    <BookingPolicyPage information={information} content={content} rates={rates} roomPhoto={room ?? hero} arrivalPhoto={entrance ?? hero} />
    <footer className="booking-policy-footer">
      <small>© {new Date().getFullYear()} {content.identity.name}</small>
      <nav aria-label="Policies"><Link href="/booking-policy" aria-current="page">Booking policy</Link><Link href="/privacy">Privacy</Link></nav>
    </footer>
  </main>;
}
