import { useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, Monitor, Pencil, Smartphone, SquareSplitHorizontal } from "lucide-react";
import { publicationChecks, websiteArea, websiteAreas } from "@/lib/website-publication";
import { websiteContentChanges, type WebsiteContent, type WebsiteImage } from "@/lib/website-content";
import type { LocationHotel } from "@/lib/location-content";
import type { PublicBookingInformation } from "@/lib/public-booking-information";
import { HotelHero, HotelAmenities, HotelContact, HotelFaq } from "@/components/landing/hotel-information";
import { hotelGalleryPhotos } from "@/lib/website-gallery";
import { StudioPhoto } from "./studio-media";
import { WebsiteFooter } from "@/components/landing/website-footer";

type ContentProps = {
  draft: WebsiteContent; published: WebsiteContent; images: WebsiteImage[];
  hotel: LocationHotel | null; edit: (area: number) => void;
};

function GalleryPreview({content,images}: {content:WebsiteContent; images:WebsiteImage[]}) {
  const photos = hotelGalleryPhotos(content,images,true);
  return <div className="studio-gallery">
    {photos.length === 0 && <p>No photos to display.</p>}
    {photos.slice(0,3).map(item => <figure key={item.id}>
      <StudioPhoto src={item.photo.src} alt={item.alt} width={420} height={220}/>
      <figcaption>{item.label}</figcaption>
    </figure>)}
    {photos.length > 3 && <small>+ {photos.length - 3} more {photos.length === 4 ? "photo" : "photos"}</small>}
    {photos[0]?.id === "pool" && <small>Editing the gallery replaces the demo collection with your selected photos.</small>}
  </div>;
}

export function StudioPreview({ draft, published, images, hotel, edit, area, information }: ContentProps & {
  area: number; information: PublicBookingInformation | null;
}) {
  const [phone,setPhone] = useState(false);
  const [live,setLive] = useState(false);
  const content = live ? published : draft;
  const props = { content, images, preview:true };
  function block(index: number, children: ReactNode) {
    return <div className="studio-block" key={index}>
      <div className="studio-screen" inert>{children}</div>
      <button className="studio-hotspot" onClick={() => edit(index)} aria-label={"Edit " + websiteAreas[index]}>
        <span><Pencil size={14}/>Edit {websiteAreas[index]}</span>
      </button>
    </div>;
  }
  const hidden = (area === 2 && !content.pageVisibility.gallery) || (area === 3 && !content.pageVisibility.amenities) ||
    (area === 5 && !content.pageVisibility.faq);
  return <aside className="si-box website-preview" aria-label="Guest preview">
    <div className="studio-row">
      <strong>Guest preview</strong>
      <div className="studio-toggle" role="group" aria-label="Preview width">
        <button aria-pressed={!phone} aria-label="Desktop preview" title="Desktop" onClick={() => setPhone(false)}><Monitor size={17}/></button>
        <button aria-pressed={phone} aria-label="Mobile preview" title="Mobile" onClick={() => setPhone(true)}><Smartphone size={17}/></button>
      </div>
    </div>
    <div className="studio-row studio-caption">
      <small>{live ? "Published copy" : "Current edits"} · Section preview</small>
      <button className="si-button" aria-pressed={live} onClick={() => setLive(!live)}><SquareSplitHorizontal size={15}/>{live ? "Show edits" : "Show published"}</button>
    </div>
    {hidden && <p>Hidden on the homepage. <button className="si-button" onClick={() => edit(8)}>Review visibility</button></p>}
    <div className="studio-device" data-phone={phone}>
      <div className="studio-mast"><b>{content.identity.shortName}</b><span>Book your stay</span></div>
      {area === 7 ? block(7, <div className="website-footer-preview"><WebsiteFooter content={content} hotel={hotel}/></div>) :
        <div className="hotel-public">
          {(area === 0 || area === 8) && block(0,<HotelHero {...props}/>)}
          {area === 1 && block(1,<HotelContact {...props} hotel={hotel}/>)}
          {area === 2 && block(2,<GalleryPreview content={content} images={images}/>)}
          {area === 3 && block(3,<HotelAmenities {...props}/>)}
          {area === 5 && (information ? block(5,<HotelFaq content={content} information={information}/>) : <p>Booking information unavailable.</p>)}
          {area === 6 && block(6,<div className="studio-legal"><h3>Privacy policy</h3>{content.legal.privacyDraft}<h3>Booking terms</h3>{content.legal.termsDraft}</div>)}
          {area === 8 && <div className="studio-sections">{Object.entries(content.pageVisibility).map(([key,value]) =>
            <div key={key}>{key}<span>{value ? "Visible" : "Hidden"}</span></div>)}</div>}
        </div>}
    </div>
  </aside>;
}

export function PublicationReview({ draft, published, images, hotel, unavailable, busy, edit, close, submit, discard }: ContentProps & {
  unavailable: boolean; busy: boolean; close: () => void; submit: (reason:string) => void; discard: () => void;
}) {
  const [reason,setReason] = useState("");
  const changes = websiteContentChanges(published,draft);
  const checks = publicationChecks(draft, images, hotel, unavailable);
  const blocked = checks.some(item => !item.ready);
  return <section className="si-box studio-review" aria-label="Review publication">
    <div className="studio-row">
      <div><small>Saved draft · {draft.isDemo ? "Demo property" : "Client property"}</small><h2>Review publication</h2></div>
      <button className="si-button" onClick={close} disabled={busy}>Close review</button>
    </div>
    {checks.map(check => <div className="studio-check" key={check.area}>
      {check.ready ? <CheckCircle2 size={17}/> : <CircleAlert size={17}/>}
      <span>{check.ready ? "Ready" : "Required"} · {check.label}</span>
      {!check.ready && <button className="si-button" disabled={busy} onClick={() => edit(check.area)}>Fix issue</button>}
    </div>)}
    {changes.length ? <>
      <p>{changes.length} changed {changes.length === 1 ? "field" : "fields"}. Guests will see the saved draft after publication.</p>
      <table className="studio-diff"><thead><tr><th>Field</th><th>Published</th><th>Saved draft</th></tr></thead>
        <tbody>{changes.map(item => <tr key={item.field}>
          <th scope="row"><button className="si-button" disabled={busy} onClick={() => edit(websiteArea(item.field))}>{item.field}</button></th>
          <td data-label="Published">{item.before}</td><td data-label="Saved draft">{item.after}</td>
        </tr>)}</tbody>
      </table>
    </> : <p>No content differences.</p>}
    <label className="website-field"><span>Publication reason</span>
      <input value={reason} disabled={busy} maxLength={500} onChange={event => setReason(event.target.value)} placeholder="Describe the change for the audit log"/>
    </label>
    <div className="studio-row">
      <button className="si-button danger" disabled={busy} onClick={discard}>Discard draft</button>
      <button className="si-button primary" disabled={busy || blocked || reason.trim().length < 3 || !changes.length} onClick={() => submit(reason.trim())}>Publish saved draft</button>
    </div>
  </section>;
}
