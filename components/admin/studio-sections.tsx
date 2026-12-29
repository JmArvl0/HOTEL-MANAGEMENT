import { useState } from "react";
import { Building2, CarFront, ConciergeBell, Dumbbell, Info, Link2, List, MessageCircleQuestion,
  Plane, Plus, Search, ShieldCheck, UserRoundCheck, Utensils, WashingMachine, Waves, Wifi } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { WEBSITE_AMENITY_ICONS, type WebsiteContent } from "@/lib/website-content";
import { isDemoSocialLink } from "@/lib/website-social";
import { Field, Fold, Reorder, Switch, EditDialog, sectionLabels, type ChangeDraft } from "./studio-controls";
import { StudioCover, StudioMedia, type MediaProps } from "./studio-media";
import { WebsiteSocialEditor } from "./website-social-editor";

type Facility = WebsiteContent["amenities"][number];
type Question = WebsiteContent["customFaq"][number];
const icons = { wifi: Wifi, parking: CarFront, pool: Waves, fitness: Dumbbell, transfers: Plane, laundry: WashingMachine, service: ConciergeBell };
const names = { wifi:"Wi-Fi", parking:"Parking", pool:"Pool", fitness:"Fitness", transfers:"Transfers", laundry:"Laundry", service:"Service" };
const iconKey = (item: Facility) => item.icon ?? WEBSITE_AMENITY_ICONS.find(icon => icon === item.id) ?? "service";

function EntryList({ draft, change, faq = false }: { draft: WebsiteContent; change: ChangeDraft; faq?: boolean }) {
  const items = faq ? draft.customFaq : draft.amenities;
  const noun = faq ? "FAQ" : "facility";
  const [entry, setEntry] = useState<{ index: number; item: Facility | Question } | null>(null);
  const [notice, announce] = useState("");
  function start(index: number) {
    setEntry({index, item: items[index] ?? (faq ? { question:"", answer:"" } :
      { id:crypto.randomUUID(), name:"", description:"", enabled:false, icon:"service" })});
  }
  function move(index: number, to: number, label: string) {
    change(next => {
      if (faq) next.customFaq.splice(to, 0, ...next.customFaq.splice(index, 1));
      else next.amenities.splice(to, 0, ...next.amenities.splice(index, 1));
    });
    announce(label + " moved to position " + (to + 1));
  }
  const item = entry?.item;
  const index = entry?.index ?? -1;
  const adding = index === items.length;
  function set(value: Facility | Question) { setEntry({ index, item: value }); }
  return <>
    <div className="hst-list">
      {items.map((row, i) => {
        const Icon = "question" in row ? MessageCircleQuestion : icons[iconKey(row)];
        const title = "question" in row ? row.question : row.name;
        return <div className="hst-item" key={"id" in row ? row.id : i}>
          <button type="button" className="hst-summary" onClick={() => start(i)}>
            <i><Icon size={18}/></i><span>{title}<small>{"question" in row ? row.answer : row.enabled ? row.description : "Hidden"}</small></span>
          </button>
          <Reorder name={title} index={i} count={items.length} move={to => move(i, to, title)}/>
        </div>;
      })}
    </div>
    <span className="hst-sr" role="status">{notice}</span>
    <button className="hst-btn" type="button" onClick={() => start(items.length)} disabled={items.length >= (faq ? 20 : 32)}>
      <Plus size={16}/>Add {noun}
    </button>
    {item && <EditDialog title={(adding ? "Add " : "Edit ") + noun} changed={JSON.stringify(items[index]) !== JSON.stringify(item) && (!adding || !!("question" in item ? item.question || item.answer : item.name || item.description || item.enabled))}
      action={adding ? "Add " + noun : undefined} apply={save => {
        if (save) change(next => {
          if ("question" in item) next.customFaq[index] = item;
          else next.amenities[index] = item;
        });
        setEntry(null);
      }} removeText={"Remove " + noun} remove={adding ? undefined : () => {
        change(next => (faq ? next.customFaq : next.amenities).splice(index, 1));
        setEntry(null);
      }}>
      {"question" in item ? <>
        <Field label="Question" value={item.question} change={question => set({...item, question})}/>
        <Field label="Answer" rows={5} value={item.answer} change={answer => set({...item, answer})}/>
      </> : <>
        <Field label="Facility name" value={item.name} change={name => set({...item, name})}/>
        <Field label="Availability, hours and fees" rows={3} value={item.description} change={description => set({...item, description})}/>
        <div className="hst-icons" role="group" aria-label="Facility icon">
          {WEBSITE_AMENITY_ICONS.map(icon => {
            const Icon = icons[icon];
            return <button type="button" key={icon} onClick={() => set({...item, icon})}
              aria-pressed={iconKey(item) === icon}><Icon size={18}/>{names[icon]}</button>;
          })}
        </div>
        <Switch label="Show this facility" checked={item.enabled} change={enabled => set({...item, enabled})}/>
      </>}
    </EditDialog>}
  </>;
}

function Facilities({ draft, change, dining, setDining }: {
  draft: WebsiteContent; change: ChangeDraft; dining: boolean; setDining: (value: boolean) => void;
}) {
  const meal = draft.dining;
  const set = (patch: Partial<WebsiteContent["dining"]>) => change(next => Object.assign(next.dining, patch));
  const optional = (value: string) => value.trim() ? value : undefined;
  return <>
    <SlidingRail active={String(dining)} className="haven-glide" role="group" aria-label="Hotel facilities">
      <button type="button" aria-pressed={!dining} onClick={() => setDining(false)}><List size={16}/>Amenities</button>
      <button type="button" aria-pressed={dining} onClick={() => setDining(true)}><Utensils size={16}/>Dining</button>
    </SlidingRail>
    {!dining ? <>
      <EntryList draft={draft} change={change}/>
      <small>Guests see the first eight visible facilities before expanding the list. Edit room amenities in Room Types &amp; Photos.</small>
    </> : <>
      <Field label="Dining venue" path="dining.name" value={meal.name} change={name => set({name})}/>
      <Field label="Dining description" path="dining.description" rows={3} value={meal.description} change={description => set({description})}/>
      <small>The first Dining photo in your gallery appears here. The original demo uses a breakfast illustration.</small>
      <Field label="Breakfast schedule" value={meal.breakfastSchedule ?? ""} placeholder="Daily" required={false} change={value => set({breakfastSchedule:optional(value)})}/>
      <div className="hst-pair">
        <Field label="Breakfast starts" type="time" path="dining.breakfastStart" value={meal.breakfastStart} change={breakfastStart => set({breakfastStart})}/>
        <Field label="Breakfast ends" type="time" path="dining.breakfastEnd" value={meal.breakfastEnd} change={breakfastEnd => set({breakfastEnd})}/>
      </div>
      <Switch label="Breakfast included in room rates" checked={meal.breakfastIncluded} change={breakfastIncluded => set({breakfastIncluded})}/>
      <Field label="Breakfast price (₱ per guest)" type="number" path="dining.breakfastPrice" value={meal.breakfastPrice} change={value => set({breakfastPrice:Number(value)})}/>
      <Field label="Price caption" value={meal.priceCaption ?? ""} required={false} placeholder={meal.breakfastIncluded ? "In the room rate" : "Per person, per breakfast"} change={value => set({priceCaption:optional(value)})}/>
      <Fold title="Booking link" icon={Link2}>
        <Field label="Button text" value={meal.ctaText ?? ""} required={false} placeholder="Add breakfast when you book" change={value => set({ctaText:optional(value)})}/>
        <Field label="Website path" path="dining.ctaLink" maxLength={500} value={meal.ctaLink ?? ""} required={false} placeholder="/booking/search"
          error={meal.ctaLink && !/^\/(?!\/)[^\s\\]*$/.test(meal.ctaLink) ? "Use a path beginning with a single /." : ""}
          change={value => set({ctaLink:optional(value)})}/>
      </Fold>
    </>}
  </>;
}

export function StudioSections({ area, media, dining, setDining }: {
  area: number; media: MediaProps; dining: boolean; setDining: (value: boolean) => void;
}) {
  const { draft, change } = media;
  const { identity, contact, location } = draft;
  const setId = (patch: Partial<WebsiteContent["identity"]>) => change(next => Object.assign(next.identity, patch));
  if (area === 0) return <>
    <StudioCover {...media}/>
    <Field label="Hero headline" path="identity.headline" value={identity.headline} change={headline => setId({headline})}/>
    <Field label="Hero introduction" path="identity.heroLead" rows={3} maxLength={150} value={identity.heroLead} change={heroLead => setId({heroLead})}/>
    <Fold title="Hotel identity" icon={Building2}>
      <Field label="Hotel name" path="identity.name" value={identity.name} change={name => setId({name})}/>
      <Field label="Short wordmark" path="identity.shortName" maxLength={10} hint="Up to 10 characters." value={identity.shortName} change={shortName => setId({shortName})}/>
      <div className="hst-pair">
        <Field label="City" path="identity.city" value={identity.city} change={city => setId({city})}/>
        <Field label="District" path="identity.district" value={identity.district} change={district => setId({district})}/>
      </div>
    </Fold>
    <Fold title="About & search" icon={Search}>
      <Field label="About the hotel" path="identity.introduction" rows={5} value={identity.introduction} change={introduction => setId({introduction})}/>
      <Field label="Search result title" path="identity.metaTitle" value={identity.metaTitle} change={metaTitle => setId({metaTitle})}/>
    </Fold>
  </>;
  if (area === 1) return <>
    <Field label="Front Desk phone" path="contact.phone" type="tel" maxLength={50} value={contact.phone} change={v => change(next => { next.contact.phone = v; })}/>
    <Field label="Front Desk email" path="contact.email" type="email" value={contact.email} change={v => change(next => { next.contact.email = v; })}/>
    <Field label="Front Desk hours" path="contact.frontDeskHours" value={contact.frontDeskHours} change={v => change(next => { next.contact.frontDeskHours = v; })}/>
    <Field label="Entrance & arrival instructions" path="location.entranceNotes" rows={3} value={location.entranceNotes} change={v => change(next => { next.location.entranceNotes = v; })}/>
    <Fold title="Local guide & demo address" icon={Info}>
      <Field label="Local guide introduction" path="location.localGuide" rows={3} value={location.localGuide} change={v => change(next => { next.location.localGuide = v; })}/>
      <Field label="Fictional demo address" path="location.demoAddress" rows={2} value={location.demoAddress} hint="Manage the verified address in Location & places." change={v => change(next => { next.location.demoAddress = v; })}/>
    </Fold>
    <StudioCover {...media} contact/>
  </>;
  if (area === 2) return <StudioMedia {...media}/>;
  if (area === 3) return <Facilities {...{draft, change, dining, setDining}}/>;
  if (area === 5) return <>
    <small>Check-in, deposits, cancellations and minimum age come from hotel policies and payment settings.</small>
    <Field label="Children & family policy" path="family.summary" rows={3} value={draft.family.summary} change={v => change(next => { next.family.summary = v; })}/>
    <Field label="Extra beds, cots & charges" path="family.extraBeds" rows={2} value={draft.family.extraBeds} change={v => change(next => { next.family.extraBeds = v; })}/>
    <Field label="Access facilities & assistance" path="accessibility.summary" rows={3} value={draft.accessibility.summary} change={v => change(next => { next.accessibility.summary = v; })}/>
    <strong>Guest questions</strong><EntryList {...{draft, change}} faq/>
  </>;
  if (area === 6) return <>
    {draft.isDemo && <small>Guests see this demo copy marked as draft.</small>}
    <Field label="Privacy policy" path="legal.privacyDraft" rows={7} maxLength={8000} value={draft.legal.privacyDraft} change={v => change(next => { next.legal.privacyDraft = v; })}/>
    <Field label="Booking terms" path="legal.termsDraft" rows={7} maxLength={8000} value={draft.legal.termsDraft} change={v => change(next => { next.legal.termsDraft = v; })}/>
  </>;
  if (area === 7) return <WebsiteSocialEditor isDemo={draft.isDemo} links={draft.socialLinks} onChange={links => change(next => { next.socialLinks = links; })}/>;
  return <>
    <div className="hst-switches">{(Object.keys(sectionLabels) as (keyof typeof sectionLabels)[]).map(key => <Switch key={key} label={sectionLabels[key]} checked={draft.pageVisibility[key]} change={visible => change(next => { next.pageVisibility[key] = visible; })}/>)}</div>
    <Fold title="Property verification" icon={UserRoundCheck} open={!draft.isDemo}>
      <Switch label="Fictional demo hotel" checked={draft.isDemo} hint="Turning this off removes demo homepage links." change={demo => change(next => {
        next.isDemo = demo;
        next.clientInformationReviewed = false;
        if (!demo) next.socialLinks = next.socialLinks.filter(link => !isDemoSocialLink(link));
      })}/>
      {!draft.isDemo && <>
        <small>Publishing requires a verified location and uploaded property photos in the hero and gallery.</small>
        <Switch check label="I reviewed the property identity, contacts, facilities, guest information and legal copy." checked={draft.clientInformationReviewed} change={v => change(next => { next.clientInformationReviewed = v; })}/>
      </>}
    </Fold>
    <Fold title="Who can edit" icon={ShieldCheck}>
      <div><strong>Owner &amp; System Administrator</strong><small>Manage drafts, uploads, publishing and discards. Configure rooms, archive types and approve rates.</small></div>
      <div><strong>Manager</strong><small>Manage room content, photos and rate proposals. No website publishing.</small></div>
      <div><strong>Other staff &amp; guests</strong><small>View the published website.</small></div>
    </Fold>
  </>;
}
