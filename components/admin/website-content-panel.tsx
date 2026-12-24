"use client";
import { validationMessage, userMessage } from "@/lib/errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";


import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenSelect } from "@/components/ui/haven-select";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, CheckCircle2, CircleAlert, Eye, FilePenLine, RefreshCw } from "lucide-react";
import { formatHotelDateTime } from "@/lib/format";
import { publicationChecks, websiteArea, websiteAreas as areas } from "@/lib/website-publication";
import { StudioPreview, PublicationReview } from "./studio-publication";
import { StudioMedia, UploadTarget } from "./studio-media";
import "@/components/manager/staff-inbox.css";
import { WEBSITE_AMENITY_ICONS, WEBSITE_GALLERY_CATEGORIES, websiteContentSchema, websiteContentChanges, type WebsiteContent, type WebsiteImage } from "@/lib/website-content";
import { galleryCategory } from "@/lib/website-gallery";
import { WEBSITE_SAMPLE_PHOTOS } from "@/lib/website-media";
import type { LocationHotel } from "@/lib/location-content";
import type { PublicBookingInformation } from "@/lib/public-booking-information";
import LocationContentPanel from "./location-content-panel";
import { WebsiteSocialEditor } from "./website-social-editor";
import { isDemoSocialLink, validSocialUrl } from "@/lib/website-social";
import "./website-content-panel.css";

type EditorState = { draft: WebsiteContent; published: WebsiteContent; version: number; published_version: number; images: WebsiteImage[]; published_at: string | null; updated_at?: string };
function normalized(data: EditorState): EditorState {
  const draft = websiteContentSchema.safeParse(data.draft), published = websiteContentSchema.safeParse(data.published);
  if (!draft.success || !published.success || !Array.isArray(data.images)) throw Error("Content is incomplete. Reload to verify the saved version.");
  return { ...data, draft:draft.data, published:published.data };
}
function Field({ label, value, change, multiline = false, type = "text", maxLength }: { label: string; value: string | number; change: (value: string) => void; multiline?: boolean; type?: string; maxLength?: number }) { return <label className="website-field" data-field={label}><span>{label}</span>{multiline ? <textarea rows={4} value={value} maxLength={maxLength ?? 1000} onChange={e => change(e.target.value)} /> : <input type={type} value={value} maxLength={maxLength ?? 150} onChange={e => change(e.target.value)} />}</label>; }
function Check({ label, checked, change }: { label: string; checked: boolean; change: (value: boolean) => void }) { return <label className="website-check"><input type="checkbox" checked={checked} onChange={e => change(e.target.checked)} /><span>{label}</span></label>; }

export default function WebsiteContentPanel() {
  const dialogs = useActionDialogs();
  const [state, setState] = useState<EditorState | null>(null), [draft, setDraft] = useState<WebsiteContent | null>(null), [area, setArea] = useState(0);
  const [hotel, setHotel] = useState<LocationHotel | null>(null), [information, setInformation] = useState<PublicBookingInformation | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState(""), [review, setReview] = useState(false), [preview, setPreview] = useState(false);
  const [upload, setUpload] = useState<File | null>(null), [alt, setAlt] = useState(""), [kind, setKind] = useState("property");
  const [locationUnavailable,setLocationUnavailable] = useState(false);
  const syncLocation = useCallback((value:LocationHotel|null) => { setHotel(value); setLocationUnavailable(false); },[]);
  const [restoreVersion,setRestoreVersion] = useState<number | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const navigate = (index:number, focus = false) => {
    setArea(index); setReview(false); setPreview(false);
    if (focus) requestAnimationFrame(() => {
      const target = editor.current?.querySelector<HTMLElement>(index === 0 ?
        "[data-field='Hero headline'] input" : "input:not([disabled]),textarea,select,button:not([disabled])");
      target?.focus({preventScroll:true});
      target?.scrollIntoView?.({block:"center"});
    });
  };
  const load = useCallback(async () => { setBusy(true); setError(""); setRestoreVersion(null); try { const r = await fetchPublic("/api/admin/website", { cache: "no-store" }), body = await readResponse(r); if (!r.ok) { setRestoreVersion(body.restoreVersion ?? null); throw Error(body.error || "Unable to load website content."); } setLocationUnavailable(!!body.locationUnavailable); const next = normalized(body.data); setState(next); setDraft(structuredClone(next.draft)); setHotel(body.location); setInformation(body.information); setReview(false); } catch (e) { setError(userMessage(e, "Unable to load website content.")); } finally { setBusy(false); } }, []);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  const dirty = !!draft && !!state && JSON.stringify(draft) !== JSON.stringify(state.draft);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload",warn);
    return () => window.removeEventListener("beforeunload",warn);
  },[dirty]);
  function change(edit: (next: WebsiteContent) => void) { if (!draft) return; const next = structuredClone(draft); edit(next); setDraft(next); setError(""); setReview(false); setMessage(""); }
  async function write(action: "save" | "publish" | "discard", reason = "") {
    const version = state?.version ?? restoreVersion;
    if (busy || !version || (!draft && action !== "discard")) return;
    if (action === "save") { const valid = websiteContentSchema.safeParse(draft); if (!valid.success) { navigate(websiteArea(valid.error.issues[0].path.join(".")),true); setError(validationMessage(valid.error)); return; } }
    setBusy(true); setError(""); setMessage("");
    try { const r = await fetchPublic("/api/admin/website", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, version, ...(action === "save" ? { content: draft } : action === "publish" ? { reason } : {}) }) }), body = await readResponse(r); if (!r.ok) throw Error(body.error || "The change could not be saved."); const next = normalized(body.data); setState(next); setDraft(structuredClone(next.draft)); setReview(false); if (!state) await load(); setMessage(action === "publish" ? body.refreshPending ? "Website published. Page refresh is delayed. Do not publish again." : "Website published. Check the live website." : action === "save" ? "Draft saved. The public website has not changed." : "Draft restored to the published version."); } catch (e) { setError(userMessage(e, "Unable to reach the website service. Your edits remain here.")); } finally { setBusy(false); }
  }
  async function uploadPhoto() { if (!upload) return; setBusy(true); setError(""); try { const form = new FormData(); form.set("file", upload); form.set("alt", alt); form.set("imageKind", kind); const r = await fetchPublic("/api/admin/website/images", { method: "POST", body: form }), body = await readResponse(r); if (!r.ok) throw Error(body.error); setState(previous => previous ? { ...previous, images: [body.data, ...previous.images] } : previous); setUpload(null); setAlt(""); setMessage("Photo uploaded privately. Choose it below, save, then publish to show it to guests."); } catch (e) { setError(userMessage(e, "Photo upload failed.")); } finally { setBusy(false); } }
  async function removePhoto(id: string) { if (!(await dialogs.askConfirm({ title: "Delete this photo?", message: "It isn't used on any page. You can't undo this.", confirmText: "Delete photo", variant: "danger" }))) return; setBusy(true); setError(""); try { const r = await fetchPublic("/api/admin/website/images", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }), body = await readResponse(r); if (!r.ok) throw Error(body.error); setState(previous => previous ? { ...previous, images: previous.images.filter(image => image.id !== id) } : previous); setMessage("Unused photo deleted."); } catch (e) { setError(userMessage(e, "Photo deletion failed.")); } finally { setBusy(false); } }
  async function restorePublished() {
    if (await dialogs.askConfirm({ title: "Go back to the published version?", message: "All draft changes will be lost.", confirmText: "Discard draft", variant: "danger" })) void write("discard");
  }
  async function reload() {
    if (!dirty || await dialogs.askConfirm({ title: "Reload the saved version?", message: "Your unsaved changes will be lost.", confirmText: "Reload", variant: "danger" })) void load();
  }
  if (!state || !draft) return <section className="si-workspace website-editor"><h1>Haven Studio</h1>
    {error ? <div className="si-box studio-recover"><p role="alert">{error}</p>
      <button className="si-button" disabled={busy} onClick={() => void load()}>Retry</button>
      {restoreVersion && <button className="si-button" disabled={busy} onClick={() => void restorePublished()}>Restore published version</button>}
    </div> : <p role="status">Loading website content…</p>}{dialogs.view}</section>;
  const images = state.images.filter(image => !image.deleting);
  function photoSelect(label: string, value: string, select: (key: string) => void) { return <label className="website-field"><span>{label}</span><select value={value} onChange={e => select(e.target.value)}><optgroup label="Sample images">{Object.entries(WEBSITE_SAMPLE_PHOTOS).map(([key, photo]) => <option key={key} value={key}>{photo.label}{photo.isIllustrative ? " · illustrative" : " · area photo"}</option>)}</optgroup><optgroup label="Uploaded photos">{images.map(image => <option key={image.id} value={image.id}>{image.alt} · {image.image_kind}</option>)}</optgroup></select></label>; }
  let form: ReactNode;
  if (area === 0) form = <><h2>Identity & hero</h2>{Object.entries(draft.identity).map(([key, value]) => <Field key={key} label={{ name: "Hotel name", shortName: "Short wordmark (10 characters)", city: "City", district: "District", headline: "Hero headline", heroLead: "Hero introduction", introduction: "About the hotel", metaTitle: "Search result title" }[key] || key} value={value} multiline={key === "introduction"} maxLength={key === "shortName" ? 10 : undefined} change={value => change(next => { next.identity[key as keyof WebsiteContent["identity"]] = value; })} />)}{photoSelect("Hero photo", draft.media.heroImageKey, key => change(next => { next.media.heroImageKey = key; }))}</>;
  else if (area === 1) form = <><h2>Contact & arrival</h2>{Object.entries(draft.contact).map(([key, value]) => <Field key={key} label={{ phone: "Front Desk phone", email: "Front Desk email", frontDeskHours: "Front Desk hours" }[key] || key} value={value} type={key === "email" ? "email" : "text"} change={value => change(next => { next.contact[key as keyof WebsiteContent["contact"]] = value; })} />)}<Field label="Fictional demo address" multiline value={draft.location.demoAddress} change={value => change(next => { next.location.demoAddress = value; })} /><p>The real address, map pin and verification are managed in Location & places. Demo addresses never replace that verified record.</p><Field label="Entrance & arrival instructions" multiline value={draft.location.entranceNotes} change={value => change(next => { next.location.entranceNotes = value; })} /><Field label="Local guide introduction" multiline value={draft.location.localGuide} change={value => change(next => { next.location.localGuide = value; })} />{photoSelect("Contact background", draft.media.contactBackgroundImageKey, key => change(next => { next.media.contactBackgroundImageKey = key; }))}</>;
  else if (area === 2) form = <>
    <h2>Photos &amp; gallery</h2>
    <UploadTarget file={upload} choose={file => {
      const invalid = file && (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 5*1024*1024);
      setError(invalid ? "Choose a JPEG, PNG or WebP photo up to 5 MB." : "");
      setUpload(invalid ? null : file);
    }}/>
    {upload && <>
      <Field label="Photo description (alt text)" value={alt} change={setAlt}/>
      <label className="website-field"><span>Photo category</span><select value={kind} onChange={e => setKind(e.target.value)}>
        <option value="property">Actual property</option><option value="area">Nearby area</option></select></label>
      <button className="si-button primary" disabled={busy || alt.trim().length < 3} onClick={() => void uploadPhoto()}>Upload private photo</button>
    </>}
    <StudioMedia images={state.images} draft={draft} published={state.published} saved={state.draft}
      change={change} remove={removePhoto} fields={(photo,index) => <fieldset key={index}><legend>Photo {index + 1}</legend>{photoSelect("Image", photo.key, key => change(next => { next.media.gallery[index].key = key; }))}<Field label="Caption" value={photo.label} change={value => change(next => { next.media.gallery[index].label = value; })} /><Field label="Alt text" value={photo.alt} change={value => change(next => { next.media.gallery[index].alt = value; })} /><label className="website-field"><span>Gallery category</span><select value={galleryCategory(photo)} onChange={event => change(next => { next.media.gallery[index].category = event.target.value as NonNullable<typeof photo.category>; })}>{WEBSITE_GALLERY_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}</select></label><Field label="Supporting caption" value={photo.caption ?? ""} maxLength={250} change={value => change(next => { next.media.gallery[index].caption = value; })} /><div className="website-inline"><button onClick={() => change(next => { next.media.gallery.splice(index, 1); })}>Remove from gallery</button></div></fieldset>}/>
  </>;
  else if (area === 3) form = <>
    <h2>Amenities & dining</h2><p>These are property facilities. Room amenities remain in Room types & photos and the physical room editor. Up to eight enabled facilities appear first; guests can expand the rest.</p>
    {draft.amenities.map((item, index) => <fieldset key={item.id}>
      <legend>Facility {index + 1}</legend>
      <Check label="Show this facility" checked={item.enabled} change={value => change(next => { next.amenities[index].enabled = value; })} />
      <Field label="Facility name" value={item.name} change={value => change(next => { next.amenities[index].name = value; })} />
      <label className="website-field"><span>Facility icon</span><select value={item.icon ?? WEBSITE_AMENITY_ICONS.find(icon => icon === item.id) ?? "service"} onChange={event => change(next => { next.amenities[index].icon = event.target.value as NonNullable<typeof item.icon>; })}>{WEBSITE_AMENITY_ICONS.map(icon => <option key={icon} value={icon}>{({ wifi: "Wi-Fi", parking: "Parking", pool: "Pool", fitness: "Fitness", transfers: "Transfers", laundry: "Laundry", service: "General service" })[icon]}</option>)}</select></label>
      <Field multiline label="Availability, hours and fees" value={item.description} change={value => change(next => { next.amenities[index].description = value; })} />
      <div className="website-inline">
        <button disabled={index === 0} aria-label={`Move ${item.name} earlier`} onClick={() => change(next => { const [facility] = next.amenities.splice(index, 1); next.amenities.splice(index - 1, 0, facility); })}>Move earlier</button>
        <button disabled={index === draft.amenities.length - 1} aria-label={`Move ${item.name} later`} onClick={() => change(next => { const [facility] = next.amenities.splice(index, 1); next.amenities.splice(index + 1, 0, facility); })}>Move later</button>
        <button onClick={() => change(next => { next.amenities.splice(index, 1); })}>Remove facility</button>
      </div>
    </fieldset>)}
    <button disabled={draft.amenities.length >= 32} onClick={() => change(next => { next.amenities.push({ id: crypto.randomUUID(), name: "New facility", description: "Add verified availability, hours and charges.", enabled: false, icon: "service" }); })}>Add facility</button>
    <h3>Dining</h3>
    <p>The first Dining photo in Photos & gallery supplies this card’s image. The unchanged fictional demo uses an illustrative breakfast concept.</p>
    <Field label="Dining venue" value={draft.dining.name} change={value => change(next => { next.dining.name = value; })} />
    <Field multiline label="Dining description" value={draft.dining.description} change={value => change(next => { next.dining.description = value; })} />
    <Check label="Breakfast included in room rates" checked={draft.dining.breakfastIncluded} change={value => change(next => { next.dining.breakfastIncluded = value; })} />
    <Field type="number" label="Optional breakfast price (PHP per person)" value={draft.dining.breakfastPrice} change={value => change(next => { next.dining.breakfastPrice = Number(value); })} />
    <Field type="time" label="Breakfast starts" value={draft.dining.breakfastStart} change={value => change(next => { next.dining.breakfastStart = value; })} />
    <Field type="time" label="Breakfast ends" value={draft.dining.breakfastEnd} change={value => change(next => { next.dining.breakfastEnd = value; })} />
    <Field label="Breakfast schedule" value={draft.dining.breakfastSchedule ?? "Daily"} change={value => change(next => { next.dining.breakfastSchedule = value.trim() ? value : undefined; })} />
    <Field label="Breakfast price caption" value={draft.dining.priceCaption ?? (draft.dining.breakfastIncluded ? "In the room rate" : "Per person, per breakfast")} change={value => change(next => { next.dining.priceCaption = value.trim() ? value : undefined; })} />
    <Field label="Dining action text" value={draft.dining.ctaText ?? "Add breakfast when you book"} change={value => change(next => { next.dining.ctaText = value.trim() ? value : undefined; })} />
    <Field label="Dining action website path" maxLength={500} value={draft.dining.ctaLink ?? "/booking/search"} change={value => change(next => { next.dining.ctaLink = value.trim() ? value : undefined; })} />
  </>;
  else if (area === 4) form = <LocationContentPanel embedded onHotelChange={syncLocation}/>;
  else if (area === 5) form = <><h2>Guest information</h2><p>Check-in times, deposits, cancellation, minimum age and other operational rules come from Hotel Policies and Payment Settings.</p><Field multiline label="Children & family policy" value={draft.family.summary} change={value => change(next => { next.family.summary = value; })} /><Field multiline label="Extra beds, cots & charges" value={draft.family.extraBeds} change={value => change(next => { next.family.extraBeds = value; })} /><Field multiline label="Access facilities & assistance" value={draft.accessibility.summary} change={value => change(next => { next.accessibility.summary = value; })} />{draft.customFaq.map((item, index) => <fieldset key={index}><legend>Additional FAQ {index + 1}</legend><Field label="Question" value={item.question} change={value => change(next => { next.customFaq[index].question = value; })} /><Field multiline label="Answer" value={item.answer} change={value => change(next => { next.customFaq[index].answer = value; })} /><button onClick={() => change(next => { next.customFaq.splice(index, 1); })}>Remove FAQ</button></fieldset>)}<button disabled={draft.customFaq.length >= 20} onClick={() => change(next => { next.customFaq.push({ question: "New question", answer: "Add a verified answer." }); })}>Add FAQ</button></>;
  else if (area === 6) form = <><h2>Legal pages</h2><p>Public pages use this copy. Demo content is explicitly marked as a draft; have client terms and privacy practices reviewed before publishing a real property.</p><Field multiline maxLength={8000} label="Privacy policy" value={draft.legal.privacyDraft} change={value => change(next => { next.legal.privacyDraft = value; })} /><Field multiline maxLength={8000} label="Booking terms" value={draft.legal.termsDraft} change={value => change(next => { next.legal.termsDraft = value; })} /></>;
  else if (area === 7) form = <WebsiteSocialEditor isDemo={draft.isDemo} links={draft.socialLinks} busy={busy} onChange={links => change(next => { next.socialLinks = links; })} />;
  else form = <><h2>Visibility & roles</h2>{Object.entries(draft.pageVisibility).map(([key, value]) => <Check key={key} label={`Show ${key}`} checked={value} change={value => change(next => { next.pageVisibility[key as keyof WebsiteContent["pageVisibility"]] = value; })} />)}<Check label="Fictional demo hotel (sample details remain clearly labelled)" checked={draft.isDemo} change={value => change(next => { next.isDemo = value; next.clientInformationReviewed = false; if (!value) next.socialLinks = next.socialLinks.filter(link => !isDemoSocialLink(link)); })} /><Check label="I have reviewed the client identity, contacts, facilities, guest information and legal copy" checked={draft.clientInformationReviewed} change={value => change(next => { next.clientInformationReviewed = value; })} /><p>A real-property publication also requires a verified published location and uploaded property photos for the hero and gallery.</p><table><caption>Configuration permissions</caption><thead><tr><th>Role</th><th>Website content</th><th>Room catalog</th></tr></thead><tbody><tr><th>Owner</th><td>Draft, upload, publish, discard</td><td>Configure, archive, approve rates</td></tr><tr><th>System Administrator</th><td>Draft, upload, publish, discard</td><td>Configure, archive, approve rates</td></tr><tr><th>Manager</th><td>No website publishing</td><td>Content, photos, rooms, rate proposals</td></tr><tr><th>Other staff / guest</th><td>View published site</td><td>No catalog configuration</td></tr></tbody></table></>;
  const invalidSocial = draft.socialLinks.find(link => !validSocialUrl(link.platform, link.url, draft.isDemo));
  const changes = websiteContentChanges(state.published, draft);
  const changed = new Set<number>(changes.map(item => websiteArea(item.field)));
  const blockers = publicationChecks(draft,images,hotel,locationUnavailable).filter(item => !item.ready);
  const content = { draft, published:state.published, images, hotel, edit:(index:number) => navigate(index,true) };
  const separate = area === 4;
  return <section className="website-editor si-workspace" aria-busy={busy}>
    {dialogs.view}
    <header className="si-title">
      <div><small>Website content · {draft.isDemo ? "Demo property" : "Client property"}</small><h1>Haven Studio</h1></div>
      <div className="si-actions">
        <a className="si-button" href="/" target="_blank" rel="noopener noreferrer">View live website <ArrowUpRight size={15}/></a>
        {!separate && !review && <>
          <button className="si-button" disabled={busy || !dirty || !!invalidSocial} onClick={() => void write("save")}>Save draft</button>
          <button className="si-button primary" disabled={busy || dirty} onClick={() => setReview(true)}>Review &amp; publish</button>
        </>}
      </div>
    </header>
    <div className="si-box studio-progress">
      <div><CheckCircle2 size={17}/><span><strong>Published v{state.published_version}</strong><small>{state.published_at ? formatHotelDateTime(state.published_at) : "Original website"}</small></span></div>
      <div><FilePenLine size={17}/><span><strong>{dirty ? "Unsaved edits" : "Saved draft v" + state.version}</strong>
        <small>{state.updated_at && !dirty ? "Updated " + formatHotelDateTime(state.updated_at) : changes.length + " field differences"}</small></span></div>
      <div>{blockers.length || dirty ? <CircleAlert size={17}/> : <CheckCircle2 size={17}/>}
        <span><strong>{blockers.length ? blockers.length + " publication checks" : dirty ? "Save before review" : "Ready for review"}</strong>
          <small>{separate ? "Location saves separately" : blockers[0]?.label ?? (draft.isDemo ? "Demo content" : "Client content")}</small></span>
        {!!blockers.length && <button className="si-button" onClick={() => navigate(blockers[0].area,true)}>Fix issue</button>}
      </div>
    </div>
    {invalidSocial && area !== 7 && <p role="alert">Complete the {invalidSocial.platform} link in Footer &amp; social links before saving.</p>}
    {locationUnavailable && !separate && <p className="website-notice">Location check unavailable. Open Location &amp; places to recheck the published pin.</p>}
    {error && <div className="website-alert" role="alert"><p>{error}</p><button className="si-button" disabled={busy} onClick={() => void reload()}><RefreshCw size={15}/>Reload saved version</button></div>}
    {message && <p className="website-notice" role="status">{message}</p>}
    {review ? <PublicationReview {...content} unavailable={locationUnavailable} busy={busy} close={() => setReview(false)}
      submit={reason => void write("publish",reason)} discard={() => void restorePublished()}/> :
    <div className="studio-layout">
      <div className="studio-section-picker">
        <HavenSelect ariaLabel="Choose website section" disabled={busy} value={String(area)}
          options={areas.map((name,index) => ({value:String(index),label:name+(changed.has(index) ? " · Changed" : "")}))}
          onChange={value => navigate(Number(value))}/>
      </div>
      <nav className="website-area-nav" aria-label="Website content areas">
        <small>Sections</small>
        {areas.map((name,index) => <button key={name} disabled={busy} aria-current={index === area ? "page" : undefined}
          onClick={() => navigate(index)}>{name}{changed.has(index) && <span aria-hidden="true" title="Changed from published"/>}</button>)}
      </nav>
      <div className="studio-main" data-location={separate}>
        {!separate && <div className="studio-toggle studio-mobile" role="group" aria-label="Workspace">
          <button aria-pressed={!preview} onClick={() => setPreview(false)}><FilePenLine size={15}/>Edit</button>
          <button aria-pressed={preview} onClick={() => setPreview(true)}><Eye size={15}/>Preview</button>
        </div>}
        <div ref={editor} className="website-editor-grid" data-separate={separate} data-preview={preview}>
          {separate ? form : <>
            <fieldset disabled={busy} className="website-form si-box">{form}</fieldset>
            <StudioPreview {...content} area={area} information={information}/>
          </>}
        </div>
      </div>
    </div>}
  </section>;
}
