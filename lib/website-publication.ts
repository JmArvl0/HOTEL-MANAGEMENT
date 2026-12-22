import type { LocationHotel } from "./location-content";
import type { WebsiteContent, WebsiteImage } from "./website-content";

export const websiteAreas = ["Identity & hero", "Contact & arrival", "Photos & gallery", "Amenities & dining",
  "Location & places", "Guest information", "Legal pages", "Footer & social links", "Visibility & roles"] as const;

export function websiteArea(field: string) {
  const root = field.split(/[ ./]/)[0].toLowerCase();
  if (root === "media") return /hero/i.test(field) ? 0 : /contact/i.test(field) ? 1 : 2;
  if (root === "contact" || root === "location") return 1;
  if (root === "dining" || root === "amenities") return 3;
  if (["custom","customfaq","accessibility","family"].includes(root)) return 5;
  if (root === "legal") return 6;
  if (root.startsWith("social")) return 7;
  return root === "identity" ? 0 : 8;
}

export function publicationChecks(content: WebsiteContent, images: WebsiteImage[], hotel: LocationHotel | null, unavailable: boolean) {
  const { media } = content;
  const photos = new Set(images.filter(image => image.image_kind === "property" && !image.deleting).map(image => image.id));
  const missing = media.gallery.filter(photo => !photos.has(photo.key)).length;
  if (content.isDemo) return [];
  return [
    { area:8, ready:content.clientInformationReviewed, label:"Review client information and legal copy" },
    { area:4, ready:!!hotel && !unavailable && !hotel.is_demo && hotel.status === "published" && !!hotel.verified_at &&
      hotel.latitude != null && hotel.longitude != null,
      label:unavailable ? "Location check unavailable" : "Verify and publish the hotel location" },
    { area:0, ready:photos.has(media.heroImageKey), label:"Use a property photo for the hero" },
    { area:2, ready:!missing, label:missing ? "Replace " + missing + " gallery " + (missing === 1 ? "image" : "images") + " with property photos" : "Gallery photos verified" },
  ];
}

// Keep aligned with the revision trigger in website_content_write, including Google Place ID.
export function changesHotelPin(hotel: LocationHotel, next: Partial<LocationHotel>) {
  return (["address","latitude","longitude","maps_label","google_place_id","embed_url","is_demo"] as const)
    .some(key => next[key] !== hotel[key]);
}
