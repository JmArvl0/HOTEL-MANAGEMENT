import { useState } from "react";
import { ArrowUpRight, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Expand,
  EyeOff, Globe, List, Monitor, Pencil, Send, Smartphone, SquareSplitHorizontal } from "lucide-react";
import { ConfirmDialog, Modal, ModalCloseButton } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenSelect } from "@/components/ui/haven-select";
import { websiteArea, websiteAreas, type publicationChecks } from "@/lib/website-publication";
import { websiteText, type websiteContentChanges, type WebsiteContent, type WebsiteImage } from "@/lib/website-content";
import type { LocationHotel } from "@/lib/location-content";
import type { PublicBookingInformation } from "@/lib/public-booking-information";
import { HotelHero, HotelAmenities, HotelContact, HotelFaq } from "@/components/landing/hotel-information";
import { hotelGalleryPhotos } from "@/lib/website-gallery";
import { websitePhoto } from "@/lib/website-media";
import { WebsiteFooter } from "@/components/landing/website-footer";
import { StudioPhoto } from "./studio-media";
import { Field, sectionLabels } from "./studio-controls";
import "./studio-publication.css";

type ContentProps = {
  draft: WebsiteContent; published: WebsiteContent; images: WebsiteImage[];
  hotel: LocationHotel | null; information: PublicBookingInformation | null; edit: (area: number) => void;
};

function PreviewWidth({ phone, resize }: {phone: boolean; resize: (mobile: boolean) => void}) {
  return <SlidingRail className="haven-glide" active={String(phone)} role="group" aria-label="Preview width">
    <button type="button" aria-pressed={!phone} aria-label="Desktop preview" title="Desktop" onClick={() => resize(false)}><Monitor size={16}/>Desktop</button>
    <button type="button" aria-pressed={phone} aria-label="Mobile preview" title="Mobile" onClick={() => resize(true)}><Smartphone size={16}/>Mobile</button>
  </SlidingRail>;
}

const nav = ["Welcome","Contact","Gallery","Dining","Explore","Guest guide","Policies","Social","Pages"];

function GuestPage({ content, images, hotel, area, information, go, phone, editor, compare, dining }: {
  content: WebsiteContent; images: WebsiteImage[]; hotel: LocationHotel | null; information: PublicBookingInformation | null;
  area: number; go: (index:number) => void; phone?: boolean; editor?: boolean; compare?: boolean; dining?:boolean;
}) {
  const [zoom, setZoom] = useState<number | null>(null);
  const { pageVisibility:visible, identity } = content;
  const photos = hotelGalleryPhotos(content, images, true);
  const hidden = [false, false, !visible.gallery, !visible.amenities, !visible.nearby, !visible.faq];
  const props = {content, images, preview:true};
  const hero = websitePhoto(content.media.heroImageKey, images, true);
  const enlarged = zoom === -1 ? hero : photos[zoom ?? 0]?.photo;
  const intro = area === 0 || area === 8;
  const invalidHours = !content.dining.breakfastStart || !content.dining.breakfastEnd;
  const deck = [
    {index:2, label:"Stay", photo:photos[0]?.photo},
    {index:3, label:"Dine", photo:photos.find(p => p.categories.includes("Dining"))?.photo},
    {index:4, label:"Explore", photo:content.isDemo ? websitePhoto("rizal") : undefined},
  ].filter(card => card.photo && !hidden[card.index]);
  const link = (index:number) => <button type="button" key={index} aria-current={area === index ? "page" : undefined}
    onClick={() => go(index)}>{nav[index]}</button>;
  return <div className="hst-window" data-phone={!!phone}>
    <div className="hst-page hotel-public">
      <div className="hst-mast">
        {compare ? <strong>{identity.name}</strong> : <>
          <button className="hst-brand" type="button" onClick={() => go(0)}>{identity.name || "Welcome"}</button>
          <nav aria-label="Preview navigation">{[2,3,4].filter(i => !hidden[i]).map(link)}</nav>
          <button className="hst-contact" type="button" onClick={() => go(1)}>Contact<ArrowUpRight size={14}/></button>
        </>}
      </div>
      {hidden[area] && <div className="hst-hidden"><EyeOff size={15}/>Hidden on the homepage
        {editor && <button type="button" onClick={() => go(8)}>Review visibility</button>}</div>}
      {intro && <>
        <div className="hst-hero">
          <HotelHero {...props}/>
          {!compare && (editor || hero) && <button type="button" className="hst-hotspot" aria-label={editor ? "Edit Identity & hero" : "Enlarge main image"}
            onClick={() => editor ? go(0) : setZoom(-1)}><span>{editor ? <Pencil size={16}/> : <Expand size={16}/>}</span></button>}
        </div>
        {visible.introduction && !editor && <p className="hst-intro">{websiteText(identity.introduction, content)}</p>}
        {area === 0 && !compare && !!deck.length && <div className="hst-deck">
          {deck.map(({index, label, photo}) => <button key={index} type="button" onClick={() => go(index)}>
            <StudioPhoto width={300} height={180} src={photo!.src} alt=""/>
            <span>{label}<ArrowUpRight size={15}/></span>
          </button>)}
        </div>}
      </>}
      {area === 1 && <div className="hst-contact-area" inert><HotelContact {...props} hotel={hotel}/></div>}
      {area === 2 && <div className="hst-article">
        <h2>Inside {identity.shortName}</h2>
        {!photos.length && <p>No photos to display.</p>}
        <div className="hst-photos">
          {(editor ? photos.slice(0, 3) : photos).map((p, i) =>
            <button type="button" key={p.id} onClick={() => setZoom(i)}>
              <StudioPhoto src={p.photo.src} alt={p.alt} width={420} height={220}/><span>{p.label}</span>
            </button>)}
        </div>
        {editor && photos.length > 3 && <button type="button" className="hst-more" onClick={() => setZoom(3)}>
          View {photos.length - 3} more {photos.length === 4 ? "photo" : "photos"}<ChevronRight size={16}/></button>}
        {editor && photos[0]?.id === "pool" && <small>Gallery edits replace the demo collection with your chosen photos.</small>}
      </div>}
      {(area === 3 || area === 5) && invalidHours && <p className="hst-hidden">Enter both breakfast times to preview this section.</p>}
      {area === 3 && !invalidHours && <div className="hst-article" data-dining={dining} inert><HotelAmenities {...props}/></div>}
      {area === 4 && <div className="hst-article">
        <h2>{hotel?.status === "published" && hotel.nearby_title || "Nearby places"}</h2>
        <p>{content.location.localGuide}</p>
        {hotel?.status === "published" && (content.isDemo || !hotel.is_demo && hotel.verified_at) ?
          <><p>{hotel.address}</p><h3>{hotel.directions_title}</h3><p>{hotel.directions_description}</p></> :
          <p>Contact Front Desk for directions.</p>}
      </div>}
      {area === 5 && !invalidHours && <div className="hst-article">
        {information ? <HotelFaq content={content} information={information}/> : <p>Booking information unavailable.</p>}
      </div>}
      {area === 6 && <div className="hst-article">
        <h2>Privacy policy</h2><p>{content.legal.privacyDraft}</p>
        <h2>Booking terms</h2><p>{content.legal.termsDraft}</p>
      </div>}
      {area === 7 && <div inert><WebsiteFooter content={content} hotel={hotel}/></div>}
      {area === 8 && <div className="hst-article">
        {(Object.keys(sectionLabels) as (keyof typeof sectionLabels)[]).map(key =>
          <div key={key} className="hst-line">{sectionLabels[key]}<span>{visible[key] ? <Globe size={15}/> : <EyeOff size={15}/>}
            {visible[key] ? " Visible" : " Hidden"}</span></div>)}
      </div>}
      {!compare && (!editor || area !== 0) && <div className="hst-links">
        {editor && <button type="button" className="hst-jump" onClick={() => go(area)}><Pencil size={13}/>Edit {websiteAreas[area]}</button>}
        {nav.map((_, i) => i !== area && i !== 8 && !hidden[i] && link(i))}
      </div>}
    </div>
    {zoom !== null && enlarged && <Modal isOpen className="hst-modal" size="lg" title={zoom === -1 ? identity.name : photos[zoom].label}
      onClose={() => setZoom(null)} footer={zoom >= 0 && photos.length > 1 && <>
        <button className="btn btn-soft" aria-label="Previous image" onClick={() => setZoom((zoom + photos.length - 1) % photos.length)}><ChevronLeft size={17}/></button>
        <span>{zoom + 1} / {photos.length}</span>
        <button className="btn btn-soft" aria-label="Next image" onClick={() => setZoom((zoom + 1) % photos.length)}><ChevronRight size={17}/></button>
      </>}>
      <div className="hst-full"><StudioPhoto src={enlarged.src} alt={zoom === -1 ? enlarged.alt : photos[zoom].alt} width={960} height={680}/>
        {zoom >= 0 && <p>{photos[zoom].caption}</p>}</div>
    </Modal>}
  </div>;
}

function Viewer({ draft, published, images, hotel, information, area, close, mobile }: ContentProps & {
  area:number; close: () => void; mobile:boolean;
}) {
  const [live, toggle] = useState(false);
  const [phone, resize] = useState(mobile);
  const [section, choose] = useState(area);
  return <Modal isOpen title="Website preview" className="hst-modal" size="xl" onClose={close}>
    <div className="hst-stack">
      <div className="hst-line">
        <SlidingRail className="haven-glide" active={String(live)} role="group" aria-label="Preview version">
          <button aria-pressed={!live} onClick={() => toggle(false)}>Draft</button>
          <button aria-pressed={live} onClick={() => toggle(true)}>Published</button>
        </SlidingRail>
        <PreviewWidth {...{phone, resize}}/>
      </div>
      <GuestPage content={live ? published : draft} area={section} go={choose} {...{images, hotel, information, phone}}/>
    </div>
  </Modal>;
}

export function StudioPreview(props: ContentProps & {area: number; dining:boolean; expanded:boolean; setExpanded:(open:boolean) => void}) {
  const [phone, resize] = useState(false);
  return <aside className="hst-card hst-preview" aria-label="Guest preview">
    <div className="hst-line hst-device">
      <PreviewWidth {...{phone, resize}}/>
      <button type="button" className="hst-btn" title="Expand preview" aria-label="Expand preview" onClick={() => props.setExpanded(true)}><Expand size={16}/></button>
    </div>
    <GuestPage {...props} editor content={props.draft} go={props.edit} phone={phone}/>
    {props.expanded && <Viewer {...props} mobile={phone} close={() => props.setExpanded(false)}/>}
  </aside>;
}

export function PublicationReview({ draft, published, images, hotel, information, edit, busy, checks, changes, error,
  version, liveVersion, close, submit, discard }: ContentProps & {
  checks:ReturnType<typeof publicationChecks>; changes:ReturnType<typeof websiteContentChanges>; error:string;
  busy:boolean; version:number; liveVersion:number; close: () => void; submit: (reason:string) => void; discard: () => void;
}) {
  const [reason, setReason] = useState("");
  const [compare, toggle] = useState(false);
  const [confirm, ask] = useState(false);
  const [side, swap] = useState(0);
  const changed = Array.from(new Set(changes.map(change => websiteArea(change.field))));
  const [section, choose] = useState(changed[0] ?? 0);
  const required = checks.filter(c => !c.ready);
  const valid = !!changes.length && !required.length && reason.trim().length >= 3;
  const value = (s: string) => images.find(p => p.id === s)?.alt || s;
  return <Modal isOpen className="hst-modal" title="Review & publish" size={compare ? "xl" : "lg"}
    description={"Published v" + liveVersion + " → Saved draft v" + version + (draft.isDemo ? " · Demo" : "")}
    onClose={close} showCloseButton={!busy} closeOnOverlayClick={!busy} closeOnEscape={!busy}
    footer={<>
      <button className="btn btn-soft hst-remove" disabled={busy || !changes.length} onClick={discard}>Discard draft</button>
      <ModalCloseButton disabled={busy}>Keep editing</ModalCloseButton>
      <button className="btn btn-accent" disabled={busy || !valid} onClick={() => ask(true)}><Send size={15}/>Publish saved draft</button>
    </>}>
    <fieldset className="hst-stack hst-review" disabled={busy}>
      {error && <div className="hst-error" role="alert">{error}</div>}
      {required.length ? required.map(c => <button key={c.area} className="hst-block" onClick={() => edit(c.area)}>
        <CircleAlert size={16}/>{c.label}<ChevronRight size={16}/></button>) :
        !!checks.length && <details className="hst-fold hst-pass"><summary><CheckCircle2 size={16}/>Publication checks passed<ChevronDown size={16}/></summary>
          {checks.map(c => <button key={c.area} className="hst-link" onClick={() => edit(c.area)}>{websiteAreas[c.area]}</button>)}
        </details>}
      {changes.length ? <>
        <div className="hst-line">
          <SlidingRail className="haven-glide" active={String(compare)} role="group" aria-label="Review display">
            <button aria-pressed={!compare} onClick={() => toggle(false)}><List size={15}/>Changes</button>
            <button aria-pressed={compare} onClick={() => toggle(true)}><SquareSplitHorizontal size={15}/>Compare pages</button>
          </SlidingRail>
          {compare && <HavenSelect ariaLabel="Changed section" value={String(section)}
            options={changed.map(i => ({value:String(i), label:websiteAreas[i]}))} onChange={v => choose(Number(v))}/>}
        </div>
        {compare ? <>
          <SlidingRail className="haven-glide hst-mobile-side" active={String(side)} role="group" aria-label="Compare version">
            <button aria-pressed={side === 0} onClick={() => swap(0)}>Published</button>
            <button aria-pressed={side === 1} onClick={() => swap(1)}>Saved draft</button>
          </SlidingRail>
          <div className="hst-compare" data-side={side}>{[published, draft].map((content, i) => <div key={i}>
            <strong>{i === 0 ? "Published" : "Saved draft"}</strong>
            <GuestPage compare content={content} {...{images, hotel, information}} area={section} go={choose}/>
          </div>)}</div>
          <button className="hst-link" onClick={() => edit(section)}>Edit {websiteAreas[section].toLowerCase()}<ArrowUpRight size={15}/></button>
        </> : <table className="hst-diff"><thead><tr><th>Field</th><th>Published</th><th>Saved draft</th></tr></thead>
          <tbody>{changes.map(item => <tr key={item.field}>
            <th scope="row"><button className="hst-link" onClick={() => edit(websiteArea(item.field))}>{item.field}</button></th>
            <td data-label="Published">{value(item.before)}</td><td data-label="Saved draft">{value(item.after)}</td>
          </tr>)}</tbody>
        </table>}
        <Field label="Publication reason" placeholder="What changed for guests?" maxLength={500} value={reason}
          error={reason && reason.trim().length < 3 ? "Enter at least three characters." : ""} change={setReason}/>
      </> : <p>No content differences.</p>}
    </fieldset>
    {confirm && <ConfirmDialog isOpen title="Publish to the live website?" confirmText="Confirm publish"
      message={"Guests will see all saved changes in " + changed.map(i => websiteAreas[i]).join(", ") + "."}
      disabled={busy || !valid} onClose={() => ask(false)} onConfirm={() => {ask(false); submit(reason.trim());}}/>}
  </Modal>;
}
