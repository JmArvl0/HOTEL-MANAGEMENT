import Link from "next/link";
import { ChevronDown, Coffee, ExternalLink, LogIn, LogOut, MapPin } from "lucide-react";
import { requireCustomerSession } from "@/lib/customer-auth";
import { displayTime, getOperationalPolicy } from "@/lib/hotel-policy";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import { getPublishedLocation } from "@/lib/location-content-server";
import { hotelDirections } from "@/lib/location-content";
import { FrontDeskSupport } from "@/components/customer/front-desk-support";

export default async function StayGuidePage() {
  await requireCustomerSession();
  const [policy, website, location] = await Promise.all([getOperationalPolicy(), getPublishedWebsiteContent(), getPublishedLocation()]);
  const { content } = website;
  const hotel = location.content.hotel;
  const directions = hotelDirections(hotel);
  const amenities = content.amenities.filter(item => item.enabled);
  return <div className="guest-handbook">
    <header className="customer-page-title"><h1>Stay guide</h1></header>
    <div className="guest-guide-grid">
      <section className="guest-guide-panel guest-guide-arrival">
        <h2>Arrival &amp; departure</h2>
        <dl>
          <div><dt><LogIn size={16} aria-hidden="true" />Check-in from</dt><dd>{displayTime(policy.checkInTime)}</dd></div>
          <div><dt><LogOut size={16} aria-hidden="true" />Check-out by</dt><dd>{displayTime(policy.checkOutTime)}</dd></div>
        </dl>
        <p>Hotel time · {policy.hotelTimezone}</p>
        <p>{policy.validIdRequired ? "Bring a valid government-issued ID to Front Desk." : "Check with Front Desk about arrival documents."}</p>
      </section>
      <section className="guest-guide-panel">
        <h2><MapPin size={19} aria-hidden="true" />Getting here</h2>
        {hotel ? <>
          <p><strong>{hotel.name}</strong><br />{hotel.address}</p>
          {hotel.entrance_notes && <p>{hotel.entrance_notes}</p>}
          {hotel.is_demo && <p>Demo location. Confirm the address with Front Desk before travelling.</p>}
          {directions && <a href={directions} target="_blank" rel="noopener noreferrer">Open directions <ExternalLink size={16} aria-hidden="true" /></a>}
        </> : <p>Directions are unavailable. Contact Front Desk before travelling.</p>}
      </section>
    </div>
    <section className="guest-guide-panel">
      <h2><Coffee size={19} aria-hidden="true" />Breakfast &amp; facilities</h2>
      {website.unavailable ? <p>Facility information is unavailable. Please check with Front Desk.</p> : <>
        {content.isDemo && <p>Demo information. Check your reservation for breakfast inclusions.</p>}
        <p><strong>{content.dining.name}</strong> · {displayTime(content.dining.breakfastStart)}–{displayTime(content.dining.breakfastEnd)} {content.dining.breakfastSchedule}</p>
        {!!amenities.length && <details>
          <summary>Hotel facilities <ChevronDown size={16} aria-hidden="true" /></summary>
          <ul>{amenities.map(item => <li key={item.id}><strong>{item.name}</strong> · {item.description}</li>)}</ul>
          <p>Ask Front Desk for any hours not listed.</p>
        </details>}
      </>}
    </section>
    <section className="guest-guide-panel">
      <h2>Hotel rules &amp; booking changes</h2>
      <p>Balance and incidentals due {policy.incidentalsDue.toLowerCase()}.</p>
      <ul>
        <li>{policy.petsAllowed ? "Pets are welcome under the hotel’s guidelines." : "Pets are not permitted."}</li>
        <li>{policy.smokingAllowed ? "Ask Front Desk about designated smoking areas." : "Smoking is not permitted."}</li>
        <li>Room preferences and special requests need hotel confirmation.</li>
      </ul>
      <p>Check your reservation for the cancellation deadlines, refunds and policies saved when you booked.</p>
      <Link href="/my-reservations">Manage reservations</Link>
    </section>
    <FrontDeskSupport />
  </div>;
}
