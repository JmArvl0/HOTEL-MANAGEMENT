import { bookingCheckoutEnabled } from "@/lib/booking-checkout-policy";
import { ArrowLeft, ArrowRight, BedDouble, Check, ChevronDown, Clock3, Layers, Ruler, Users } from "lucide-react";
import { BookingProgress } from "@/components/booking/booking-progress";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { publicDepositEstimate, publicDepositLabel, roomPriceTerms } from "@/lib/public-booking-information";
import { RoomPriceTerms } from "@/components/booking/room-price-terms";
import { getPublicBookingInformation } from "@/lib/public-booking-information-server";
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {calculateNights, getRoomCatalog,getRoomType,parseSearchIntent, hotelToday} from '@/lib/booking';
import {getExactRooms,type ExactRoom} from '@/lib/exact-rooms';
import {resolveRoomAmenities} from '@/lib/room-amenities';
import {roomPhotosFor} from '@/lib/room-images';
import {formatPeso} from '@/lib/format';
import {stayBlockMessage} from '@/lib/stay-rules';
import {StaySearchPanel} from '@/components/booking/stay-search-panel';
import {RoomPhotoTrigger} from '@/components/booking/room-photo-lightbox';
import {RoomPhoto} from '@/components/booking/room-photo';
import {ChooseDatesButton} from '@/components/booking/choose-dates-button';
import {PublicWebsiteNav} from '@/components/landing/public-website-nav';
import { getBreakfastChoice } from '@/lib/breakfast-server';
import { GuestReviews, PaymentMethods, RatingBadge } from '@/components/booking/booking-trust';
import { getBookingReviews } from '@/lib/stay-reviews';
import '../../search/search.css';
import './rooms.css';
import '@/components/booking/booking-a11y.css';
import '@/components/customer/breakfast-pass.css';
export default async function RoomsPage({params,searchParams}:{params:Promise<{type:string}>;searchParams:Promise<Record<string,string|undefined>>}){
 const [{type:encodedType},raw]=await Promise.all([params,searchParams]);
 let type:string;try{type=decodeURIComponent(encodedType)}catch{notFound()}
 const [information, catalog, session, reviews] = await Promise.all([
   getPublicBookingInformation(), getRoomCatalog(), getServerSession(authOptions), getBookingReviews(),
 ]);
 const room=catalog.find(r=>r.name===type);if(!room)notFound();
 const today=hotelToday(information.operations.hotelTimezone);const intent=parseSearchIntent(raw,today);
 const stay=intent.mode==='availability'?{checkIn:intent.checkIn,checkOut:intent.checkOut,guests:intent.guests}:null;
 const priceTerms=roomPriceTerms(information.operations,stay?.checkIn,today);
 const correction=intent.mode==='browse'?intent.correction:undefined;
 const validation=correction && intent.mode==='browse' && intent.notice?{field:correction.field,message:intent.notice}:undefined;
 let choices:ExactRoom[]=[];let error=false;let priced=null;
 try{if(stay){[choices,priced]=await Promise.all([getExactRooms(type,stay),getRoomType(type,stay)]);}else{const {supabase}=await import('@/lib/supabase');if(supabase){const result=await supabase.from('rooms').select('id,number,floor,amenity_additions,amenity_exclusions').eq('type',type).eq('administratively_active',true).order('number');if(result.error)throw result.error;choices=(result.data??[]).map(r=>({...r,available:false,amenities:resolveRoomAmenities(room.amenities,r.amenity_additions,r.amenity_exclusions).effective}));}}}catch{error=true;}
 const photos=roomPhotosFor(room.photos,room.name);const capacity=!!stay&&stay.guests<=room.maxGuests;
 const checkoutOpen=stay ? await bookingCheckoutEnabled() : false;
 const breakfast=stay&&capacity&&priced ? await getBreakfastChoice(room.id,stay.checkIn,stay.checkOut,stay.guests,priced.subtotal) : null;
 const ruleText = priced?.stayBlock ? stayBlockMessage(priced.stayBlock) : "";
 const availableCount = choices.filter(choice => choice.available && capacity && !ruleText).length;
 const resultCount = stay ? availableCount : choices.length;
 const illustrative = !room.photos.some(url => url.trim());
 const compareHref = stay ? `/booking/search?${new URLSearchParams({ ...stay, guests: String(stay.guests) })}` : "/booking/search";
 const deposit = priced ? publicDepositEstimate(priced.subtotal, information.deposit) : null;
 const canPay = checkoutOpen && Number(deposit) > 0;
 const nights = stay ? calculateNights(stay.checkIn, stay.checkOut) : undefined;
 const roomPath = `/booking/rooms/${encodeURIComponent(type)}`;
 const { operations, deposit: policy } = information;
 const commonAmenities = room.amenities.filter(item => choices.every(choice => choice.amenities.includes(item)));

 function bookingLink(roomId: string, offer?: string) {
   const query = new URLSearchParams({ ...stay, guests: String(stay?.guests ?? 2), roomType: type, roomId });
   if (offer) query.set("breakfast", offer);
   return `/booking/details?${query}`;
 }

 return <main className="booking-page room-search-page exact-room-page">
   <PublicWebsiteNav bookingHref="#book-form" active="Rooms" rootLinks stayAction={stay ? "Edit stay" : "Add dates"} />
   <div className="exact-room-content">
     <div className="exact-room-path">
       <nav aria-label="Breadcrumb" className="booking-breadcrumbs">
         <Link href={compareHref}><ArrowLeft size={16} aria-hidden="true" /> All room types</Link>
         <span aria-hidden="true">/</span><span aria-current="page">{room.name}</span>
       </nav>
       <BookingProgress current="Select room" verifyEmail={!session || Boolean(session.user.disabled || session.user.otpPending)} />
     </div>
     <StaySearchPanel className="exact-room-search" maxGuests={Math.min(8, room.maxGuests)}
       timeZone={operations.hotelTimezone} action={roomPath} emptyDates nights={nights}
       initial={{
         checkIn: stay?.checkIn ?? correction?.checkIn,
         checkOut: stay?.checkOut ?? correction?.checkOut,
         guests: stay?.guests ?? Math.min(99, Math.max(1, Math.trunc(Number(raw.guests)) || Math.min(2, room.maxGuests))),
       }} searched={stay ?? undefined} validation={validation} />

     <section aria-labelledby="type-name" className="exact-type-intro">
       <RoomGallery photos={photos} roomName={room.name} illustrative={illustrative} />
       <div className="exact-type-info">
         <h1 id="type-name">{room.name}</h1>
         <RatingBadge summary={reviews.byType[room.name]} />
         <p>{room.description}</p>
         <div className="room-facts">
           <span><Users size={16} aria-hidden="true" />Up to {room.maxGuests} guests</span>
           <span><BedDouble size={16} aria-hidden="true" />{room.beds}</span>
           {room.sizeSqm && <span><Ruler size={16} aria-hidden="true" />{room.sizeSqm} m²</span>}
         </div>
         {commonAmenities.length > 0 && <ul className="room-amenities">{commonAmenities.map(item =>
           <li key={item}><Check size={15} aria-hidden="true" />{item}</li>)}</ul>}
       </div>
       <div className="exact-room-price room-price">
         {priced ? <>
           <span>Estimated stay total</span>
           <strong>{formatPeso(priced.subtotal)}</strong>
           <small>{priced.nights} {priced.nights === 1 ? "night" : "nights"} · {priced.rateVaries && "From "}{formatPeso(priced.nightlyRate)} / night</small>
           {deposit !== null && <dl>
             <div><dt>Estimated deposit</dt><dd>{formatPeso(deposit)}</dd></div>
             <div><dt>Remaining balance</dt><dd>{formatPeso(priced.subtotal - deposit)}</dd></div>
           </dl>}
           {breakfast && <small>{breakfast.mode === "included" ? "Breakfast included" : "Room only. Breakfast is optional."}</small>}
         </> : <>
           <span>Starting rate</span><strong>{formatPeso(room.nightlyRate)} <span>/ night</span></strong>
           {!stay && <small>Choose dates for your stay total.</small>}
         </>}
         <RoomPriceTerms terms={priceTerms} />
       </div>
     </section>

     <section aria-labelledby="room-choice">
       <div className="exact-room-results-heading">
         <h2 id="room-choice">Choose your room</h2>
         {!error && <span>{resultCount} {resultCount === 1 ? "room" : "rooms"}{stay ? " available" : ""}</span>}
       </div>
       {!stay && <p role="status">Choose your dates to see which rooms are available.</p>}
       {stay && !capacity && <p role="alert">This type accommodates up to {room.maxGuests} guests. Adjust your party size or <Link href={compareHref}>choose another type</Link>.</p>}
       {stay && availableCount > 0 && !canPay && <p role="status" className="booking-checkout-notice">Online checkout is unavailable. <Link href="/#contact">Contact Front Desk to book an available room.</Link></p>}
       {stay && capacity && !error && ruleText && <div className="booking-empty" role="status">
         <h2>{ruleText}</h2>
         <p>Change your dates to book this room type, or see which other types take this stay.</p>
         <div className="room-actions"><ChooseDatesButton label="Edit stay dates" /><Link className="btn btn-soft" href={compareHref}>Compare room types</Link></div>
       </div>}
       {stay && capacity && !error && !ruleText && availableCount === 0 && <div className="booking-empty" role="status">
         <h2>No rooms of this type are available</h2>
         <p>Try other dates or compare all room types for your stay.</p>
         <div className="room-actions"><ChooseDatesButton label="Edit stay dates" /><Link className="btn btn-soft" href={compareHref}>Compare room types</Link></div>
       </div>}
       {raw.changed && <p role="alert">That room is no longer available. Please choose another room below.</p>}
       {error ? <div role="alert"><p>Live rooms are temporarily unavailable.</p>
         <Link href={`${roomPath}?${new URLSearchParams(raw as Record<string, string>)}`}>Try again</Link>
       </div> : <div className="exact-room-grid">{choices.map(choice => {
         const available = !!stay && capacity && choice.available && !ruleText;
         const status = !stay ? "Check dates" : available ? "Available" : ruleText && choice.available ? "Not for these dates" : "Unavailable";
         const href = bookingLink(choice.id, breakfast?.mode === "included" ? breakfast.id : undefined);
         return <article key={choice.id} className={`exact-room-card${stay && !available ? ' is-unavailable' : ''}`}>
           <div className="exact-room-heading">
             <h3>Room {choice.number}</h3>
             <span><Layers size={15} aria-hidden="true" /> Floor {choice.floor}</span>
           </div>
           <span className="exact-status" data-available={available}>{status}</span>
           <details>
             <summary>Room amenities <ChevronDown size={16} aria-hidden="true" /></summary>
             <p>{choice.amenities.join(" · ") || "Ask Front Desk about amenities."}</p>
           </details>
           <div className="exact-book">
             {!stay ? <ChooseDatesButton /> : available && canPay ? breakfast?.mode === "optional" ? (
               <div className="exact-breakfast-actions">
                 <Link className="btn btn-accent" href={href}>Book Room {choice.number} · room only</Link>
                 <Link className="btn btn-soft" href={bookingLink(choice.id, breakfast.id)}>Room {choice.number} with breakfast · {formatPeso(breakfast.total)}</Link>
               </div>
             ) : <Link className="btn btn-accent" href={href}>Book Room {choice.number}{breakfast?.mode === "included" ? " · breakfast included" : ""} <ArrowRight size={17} aria-hidden="true" /></Link>
             : available ? <Link className="btn btn-soft" href="/#contact">Contact Front Desk to book</Link>
             : <button className="btn" disabled>{status}</button>}
           </div>
         </article>;
       })}</div>}
       {!error && !stay && !choices.length && <p>No rooms are currently published for this type.</p>}
     </section>

     {reviews.byType[room.name]?.count
       ? <GuestReviews id="type-reviews" title={`Guests on ${room.name}`} summary={reviews.byType[room.name]} reviews={reviews.latestByType[room.name] ?? []} />
       : <GuestReviews id="type-reviews" title="What guests say" scope="No reviews for this room type yet. These are from stays across the hotel." summary={reviews.hotel} reviews={reviews.latest} />}

     <section className="exact-room-policy" aria-label="Booking terms">
       <Clock3 size={20} aria-hidden="true" />
       <div>
         <h2>Before you reserve</h2>
         <p>Your {policy.holdMinutes}-minute room hold begins after you submit guest details. {policy.enabled
           ? `Your reservation is confirmed once we verify your ${publicDepositLabel(policy)} deposit.`
           : "Online deposits are unavailable. Contact Front Desk for assistance."}</p>
         <p>Rates include {operations.vatRateBp / 100}% VAT and {operations.serviceChargeBp / 100}% service charge.</p>
         <p>Balance due · {policy.remainingBalanceDue}</p>
         <PaymentMethods online={policy.enabled} />
       </div>
       <Link href="/booking-policy">Booking policy <ArrowRight size={16} aria-hidden="true" /></Link>
     </section>
   </div>
 </main>;
}

function RoomGallery({ photos, roomName, illustrative }: { photos: string[]; roomName: string; illustrative: boolean }) {
  return <figure>
    <RoomPhoto src={photos[0]} alt={illustrative ? "Illustrative hotel room" : `${roomName} room type`} />
    <figcaption className="room-photo-source">{illustrative ? "Illustrative photo" : "Room type photo"}</figcaption>
    <RoomPhotoTrigger photos={photos} roomName={roomName} />
  </figure>;
}
