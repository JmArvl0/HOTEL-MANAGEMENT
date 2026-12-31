import type { Metadata } from "next";
import { LandingImage } from "./landing-image";
import { Suspense } from "react";
import { ReviewGallery } from "@/components/booking/review-reader";
import { Check, ArrowRight } from "lucide-react";
import { getPublishedReviews } from "@/lib/stay-reviews";
import { getHomeLocation, getHomeRooms, getHomeWebsite } from "@/lib/homepage-server";
import { websiteText } from "@/lib/website-content";
import { getPublicBookingInformation } from "@/lib/public-booking-information-server";
import { PublicWebsiteNav } from "./public-website-nav";
import { WebsiteFooter } from "./website-footer";
import { HomeBooking, HeroBookingForm } from "./booking-intent";
import { HotelHero, HotelAmenities, HotelAmenitiesDecoration, HotelAmenitiesDivider, HotelGallery, HotelContact, HotelFaq } from "./hotel-information";
import { WebsiteLocation } from "./website-location";
import { LocationLoading } from "./location-sections";
import { HotelArrivalDecoration, HotelArrivalDivider } from "./hotel-faq";
import { HotelScrollReveal } from "./hotel-scroll-reveal";
import "./hotel-rooms.css";
import "./landing-polish.css";

export async function websiteHomeMetadata(): Promise<Metadata> {
  const { content } = await getHomeWebsite();
  return { title: websiteText(content.identity.metaTitle, content), description: content.identity.heroLead };
}

export async function HotelHome() {
  const [website, location, information, reviews, rooms] = await Promise.all([
    getHomeWebsite(), getHomeLocation(), getPublicBookingInformation(), getPublishedReviews(), getHomeRooms(),
  ]);
  const { content, images } = website;
  return <HotelScrollReveal>
    <HomeBooking rooms={rooms.content} unavailable={rooms.unavailable} timeZone={information.operations.hotelTimezone}>
      <PublicWebsiteNav content={content} page="home" />
      <div className="hotel-hero-stage">
        <HotelHero content={content} images={images} />
        <section className="hotel-booking" id="book" aria-labelledby="booking-title">
          <HeroBookingForm />
        </section>
      </div>
      {website.unavailable && <p className="hotel-demo-banner" role="status">Some hotel information is temporarily unavailable.</p>}
    </HomeBooking>
    {content.pageVisibility.amenities && <section className="hotel-section hotel-amenities-section" id="amenities" aria-labelledby="hotel-amenities-title"><HotelAmenitiesDecoration /><header><HotelAmenitiesDivider /><h2 id="hotel-amenities-title">Amenities & dining</h2><p>Comfort, convenience and dining throughout your stay.</p></header><HotelAmenities content={content} images={images} viewport /></section>}
    {content.pageVisibility.gallery && <section className="hotel-section hotel-gallery-section" id="gallery" aria-label="Inside Haven"><HotelGallery content={content} images={images} /></section>}
    {reviews.length > 0 && <section className="hotel-section coast-reviews" id="reviews" aria-labelledby="guest-experiences">
      <header><h2 id="guest-experiences">Guest experiences</h2></header>
      <ReviewGallery reviews={reviews} photos={Object.fromEntries(rooms.content.map(room =>
        [room.name, room.photo_urls?.find(url => url.trim()) || ""]))} />
    </section>}
    <Suspense fallback={<LocationLoading />}>
      <WebsiteLocation
        snapshot={{ location, website }}
        showHotelCard={false}
        showNearby={content.pageVisibility.nearby}
        nearbyIntro={content.isDemo ? undefined : content.location.localGuide}
        contact={!content.isDemo ?
          <section id="contact" aria-labelledby="hotel-contact-title">
            <header className="wl-intro" id="location">
              <h2 id="hotel-contact-title">{content.isDemo ? "Location" : "Location & contact"}</h2>
            </header>
            <HotelContact content={content} images={images} hotel={location.content.hotel} />
          </section> : undefined
        }
      />
    </Suspense>
    {content.pageVisibility.faq && <section className="hotel-section hotel-arrival" id="faq" aria-labelledby="hotel-arrival-title"><HotelArrivalDecoration /><header><HotelArrivalDivider /><h2 id="hotel-arrival-title">Before you arrive</h2><p>Check-in, breakfast, families, access and policies.</p></header><HotelFaq content={content} information={information} /></section>}
    <section className="hotel-section hotel-closing" aria-labelledby="hotel-closing-title">
      <LandingImage className="hotel-closing-art" src="/decor/haven-courtyard.webp" width={1344} height={517} alt="" sizes="(max-width: 720px) 94vw, (max-width: 1400px) 56vw, 800px" />
      <div className="hotel-closing-copy">
        <h2 id="hotel-closing-title">Ready to find your room?</h2>
        <ul className="hotel-closing-points">
          <li><Check size={16} aria-hidden="true" />Live availability for every room type</li>
          <li><Check size={16} aria-hidden="true" />Your room is held while you submit the deposit</li>
          <li><Check size={16} aria-hidden="true" />Front Desk help before you book</li>
        </ul>
      </div>
      <div className="hotel-actions"><a href="#book" className="coast-button">Check availability <ArrowRight size={16} aria-hidden="true" /></a></div>
    </section>
    <WebsiteFooter content={content} hotel={location.content.hotel} />
  </HotelScrollReveal>;
}
