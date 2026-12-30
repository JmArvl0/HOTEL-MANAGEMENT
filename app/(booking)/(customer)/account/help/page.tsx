import { GuestHelp } from "@/components/customer/guest-help";
import { helpQuestions } from "@/components/customer/help-questions";
import { publishedDesk } from "@/components/customer/front-desk-support";
import { getOperationalPolicy } from "@/lib/hotel-policy";
import { getPublishedLocation } from "@/lib/location-content-server";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import { hotelGalleryPhotos } from "@/lib/website-gallery";

export default async function HelpPage() {
  const [policy, website, location] = await Promise.all([
    getOperationalPolicy(), getPublishedWebsiteContent(), getPublishedLocation(),
  ]);
  const content = website.unavailable ? null : website.content;
  const gallery = content?.pageVisibility.gallery ? hotelGalleryPhotos(content, website.images) : [];
  const hero = gallery.find(item => item.id === "lobby")
    ?? gallery.find(item => item.categories.includes("Shared Spaces"))
    ?? gallery.find(item => item.categories.includes("Exterior"));
  return <GuestHelp contact={publishedDesk(website)}
    photo={hero && { src: hero.photo.src, alt: hero.alt }}
    topics={helpQuestions(policy, content, location.unavailable ? null : location.content.hotel)} />;
}
