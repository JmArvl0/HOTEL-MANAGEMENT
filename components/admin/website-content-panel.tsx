"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Building2, CheckCircle2, ChevronRight, CircleAlert, Eye, FilePenLine,
  Globe, Images, Info, MapPin, Phone, RefreshCw, RotateCcw, Save, Send, Share2, Utensils } from "lucide-react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenSelect } from "@/components/ui/haven-select";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { useUnsavedChanges } from "@/components/ui/unsaved-changes";
import { validationMessage, userMessage } from "@/lib/errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import { publicationChecks, websiteArea, websiteAreas as areas } from "@/lib/website-publication";
import { websiteContentSchema, websiteContentChanges, type WebsiteContent, type WebsiteImage } from "@/lib/website-content";
import type { LocationHotel } from "@/lib/location-content";
import type { PublicBookingInformation } from "@/lib/public-booking-information";
import LocationContentPanel from "./location-content-panel";
import { StudioPreview, PublicationReview } from "./studio-publication";
import { StudioSections } from "./studio-sections";
import "./website-content-panel.css";

const icons = [Building2, Phone, Images, Utensils, MapPin, Info, BookOpen, Share2, Eye];

type EditorState = { draft: WebsiteContent; published: WebsiteContent; version: number; published_version: number; images: WebsiteImage[]; published_at: string | null; updated_at?: string };
function normalized(data: EditorState): EditorState {
  const draft = websiteContentSchema.safeParse(data.draft), published = websiteContentSchema.safeParse(data.published);
  if (!draft.success || !published.success || !Array.isArray(data.images)) throw Error("Content is incomplete. Reload to verify the saved version.");
  return { ...data, draft:draft.data, published:published.data };
}

export default function WebsiteContentPanel() {
  const dialogs = useActionDialogs();
  const [state, setState] = useState<EditorState | null>(null), [draft, setDraft] = useState<WebsiteContent | null>(null), [area, setArea] = useState(0);
  const [hotel, setHotel] = useState<LocationHotel | null>(null), [information, setInformation] = useState<PublicBookingInformation | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState(""), [review, setReview] = useState(false), [preview, setPreview] = useState(false);
  const [mobilePreview, showPreview] = useState(false);
  const [dining, setDining] = useState(false);
  const [locationUnavailable,setLocationUnavailable] = useState(false);
  const syncLocation = useCallback((value:LocationHotel|null) => { setHotel(value); setLocationUnavailable(false); },[]);
  const [restoreVersion,setRestoreVersion] = useState<number | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const navigate = (index: number, focus = false, path = "") => {
    setArea(index); showPreview(false); setReview(false); setPreview(false);
    if (index === 3 && path) setDining(path.startsWith("dining"));
    if (focus) requestAnimationFrame(() => {
      const field = path && editor.current?.querySelector<HTMLElement>('[data-path="' + path + '"]');
      if (field) field.closest("details")?.setAttribute("open", "");
      const target = (field && field.querySelector<HTMLElement>("input,textarea")) ||
        editor.current?.querySelector<HTMLElement>(index === 0 ?
          "[data-field='Hero headline'] input" : "input:not([disabled]),textarea,select,button:not([disabled])");
      target?.focus({preventScroll:true});
      target?.scrollIntoView?.({block:"nearest"});
    });
  };
  const load = useCallback(async () => { setBusy(true); setError(""); setMessage(""); setRestoreVersion(null); try { const r = await fetchPublic("/api/admin/website", { cache: "no-store" }), body = await readResponse(r); if (!r.ok) { setRestoreVersion(body.restoreVersion ?? null); throw Error(body.error || "Unable to load website content."); } setLocationUnavailable(!!body.locationUnavailable); const next = normalized(body.data); setState(next); setDraft(structuredClone(next.draft)); setHotel(body.location); setInformation(body.information); setReview(false); } catch (e) { setError(userMessage(e, "Unable to load website content.")); } finally { setBusy(false); } }, []);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  const dirty = !!draft && !!state && JSON.stringify(draft) !== JSON.stringify(state.draft);
  useUnsavedChanges(dirty);
  function change(edit: (next: WebsiteContent) => void) { if (!draft) return; const next = structuredClone(draft); edit(next); setDraft(next); setError(""); setReview(false); setMessage(""); }
  async function write(action: "save" | "publish" | "discard", reason = "") {
    const version = state?.version ?? restoreVersion;
    if (busy || !version || (!draft && action !== "discard")) return;
    if (action === "save") { const valid = websiteContentSchema.safeParse(draft); if (!valid.success) { const path = valid.error.issues[0].path.join("."); navigate(websiteArea(path), true, path); setError(validationMessage(valid.error)); return; } }
    setBusy(true); setError(""); setMessage("");
    try { const r = await fetchPublic("/api/admin/website", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, version, ...(action === "save" ? { content: draft } : action === "publish" ? { reason } : {}) }) }), body = await readResponse(r); if (!r.ok) throw Error(body.error || "The change could not be saved."); const next = normalized(body.data); setState(next); setDraft(structuredClone(next.draft)); setReview(false); if (!state) await load(); setMessage(action === "publish" ? body.refreshPending ? "Website published. Page refresh is delayed. Do not publish again." : "Website published. Check the live website." : action === "save" ? "Draft saved. The public website has not changed." : "Draft restored to the published version."); } catch (e) { setError(userMessage(e, "Unable to reach the website service. Your edits remain here.")); } finally { setBusy(false); }
  }
  async function restorePublished() {
    if (await dialogs.askConfirm({ title: "Go back to the published version?", message: "All draft changes will be lost.", confirmText: "Discard draft", variant: "danger" })) void write("discard");
  }
  async function reload() {
    if (!dirty || await dialogs.askConfirm({ title: "Reload the saved version?", message: "Your unsaved changes will be lost.", confirmText: "Reload", variant: "danger" })) void load();
  }
  async function undo() {
    if (state && await dialogs.askConfirm({ title:"Revert unsaved edits?", message:"Return to the last saved website draft? Location changes are separate.", confirmText:"Revert edits", variant:"danger" })) {
      setDraft(structuredClone(state.draft)); setError(""); setMessage("Restored the last saved draft.");
    }
  }
  if (!state || !draft) return <section className="hst-root"><h1>Website Content</h1>
    {error ? <div className="hst-card hst-recover"><p role="alert">{error}</p>
      <button className="hst-btn" disabled={busy} onClick={() => void load()}>Retry</button>
      {restoreVersion && <button className="hst-btn" disabled={busy} onClick={() => void restorePublished()}>Restore published version</button>}
    </div> : <p role="status">Loading website content…</p>}{dialogs.view}</section>;

  const images = state.images.filter(image => !image.deleting);
  const changes = websiteContentChanges(state.published, draft);
  const changed = new Set<number>(changes.map(item => websiteArea(item.field)));
  const checks = publicationChecks(draft, images, hotel, locationUnavailable);
  const blockers = checks.filter(item => !item.ready);
  const separate = area === 4;
  const content = { draft, published:state.published, images, hotel, information, edit:(index: number) => navigate(index, true) };
  const media = { draft, saved:state.draft, published:state.published, images:state.images, change,
    updateImages:(next: WebsiteImage[]) => setState(previous => previous && {...previous, images:next}) };
  return <section className="hst-root" aria-busy={busy}>
    <header className="hst-line hst-head">
      <div>
        <h1>Website Content</h1>
        <div className="hst-state">
          <a href="/" target="_blank" rel="noopener noreferrer" title={state.published_at ? formatHotelDateTime(state.published_at) : "View live website"}>
            <Globe size={14}/>Published v{state.published_version}<ArrowUpRight size={13}/>
          </a>
          <span>·</span>
          <span className={dirty ? "hst-dirty" : undefined} title={state.updated_at ? formatHotelDateTime(state.updated_at) : undefined}>
            {dirty ? "Unsaved edits" : "Saved draft v" + state.version}
          </span>
          {draft.isDemo && <span>· Demo</span>}
        </div>
      </div>
      {!separate && <div className="hst-actions">
        {dirty && <button className="hst-link" disabled={busy} onClick={() => void undo()}><RotateCcw size={15}/>Revert edits</button>}
        <button className="hst-btn" disabled={busy} onClick={() => setPreview(true)}><Eye size={16}/>Preview</button>
        <button className="hst-btn" disabled={busy || !dirty} onClick={() => void write("save")}><Save size={16}/>Save draft</button>
        <button className="hst-btn primary" disabled={busy || dirty} title={dirty ? "Save your draft first" : undefined} onClick={() => setReview(true)}>
          <Send size={16}/>Review &amp; publish
        </button>
      </div>}
    </header>
    {!separate && !!blockers.length && <button className="hst-block" disabled={busy} onClick={() => navigate(blockers[0].area, true)}>
      <CircleAlert size={17}/>{blockers[0].label}<ChevronRight size={16}/>
    </button>}
    {locationUnavailable && !separate && !blockers.some(c => c.area === 4) &&
      <button className="hst-block" onClick={() => navigate(4)}>Location unavailable. Recheck the hotel pin.<ChevronRight size={16}/></button>}
    {error && !review && <div role="alert" className="hst-alert"><p>{error}</p>
      <button className="hst-btn" disabled={busy} onClick={() => void reload()}><RefreshCw size={15}/>Reload saved version</button></div>}
    {message && <div role="status" className="hst-notice"><CheckCircle2 size={16}/>{message}</div>}
    <div className="hst-mobile-tools">
      <HavenSelect ariaLabel="Choose website section" disabled={busy} value={String(area)}
        options={areas.map((name, i) => ({value:String(i), label:name + (changed.has(i) ? " · Changed" : "")}))}
        onChange={value => navigate(Number(value))}/>
      {!separate && <SlidingRail className="haven-glide hst-mobile" active={String(mobilePreview)} role="group" aria-label="Workspace">
        <button aria-pressed={!mobilePreview} onClick={() => showPreview(false)}><FilePenLine size={15}/>Edit</button>
        <button aria-pressed={mobilePreview} onClick={() => showPreview(true)}><Eye size={15}/>Preview</button>
      </SlidingRail>}
    </div>
    <div className="hst-body" data-location={separate} data-preview={mobilePreview}>
      <nav className="hst-card hst-nav" aria-label="Website content areas">
        {areas.map((title, i) => {
          const Icon = icons[i], blocked = blockers.some(c => c.area === i);
          return <button key={title} disabled={busy} aria-label={title} aria-current={i === area ? "page" : undefined}
            title={blocked ? "Needs review" : changed.has(i) ? "Changed from published" : undefined}
            onClick={() => navigate(i)}>
            <Icon size={16}/><span>{title}</span>
            {blocked ? <CircleAlert size={15} aria-label="Needs review"/> : changed.has(i) ? <i aria-label="Changed"/> : null}
          </button>;
        })}
      </nav>
      {separate ? <div ref={editor}><LocationContentPanel embedded onHotelChange={syncLocation}/></div> : <>
        <div className="hst-card hst-editor" ref={editor}>
          <h2>{areas[area]}</h2>
          <fieldset className="hst-stack" disabled={busy} key={area} aria-label={areas[area]}>
            <StudioSections {...{area, media, dining, setDining}}/>
          </fieldset>
        </div>
        <StudioPreview {...content} area={area} dining={dining} expanded={preview} setExpanded={setPreview}/>
      </>}
    </div>
    {review && <PublicationReview {...content} checks={checks} busy={busy} changes={changes} error={error}
      version={state.version} liveVersion={state.published_version} close={() => setReview(false)}
      submit={reason => void write("publish",reason)} discard={() => void restorePublished()}/>}
    {dialogs.view}
  </section>;
}
