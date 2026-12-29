"use client";

import { validationMessage } from "@/lib/errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import Image from "next/image";
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { RefreshCw, ArrowUpRight, ImageIcon, MapPinned, Route } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenErrorAlert, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useUnsavedChanges } from "@/components/ui/unsaved-changes";
import { locationImageUrl, locationSaveSchema, SAMPLE_IMAGES, type LocationEditorData, type LocationHotel, type LocationPlace } from "@/lib/location-content";
import { changesHotelPin } from "@/lib/website-publication";
import { ExploreDirectory, singular, type Kind, type ContentRow } from "./explore-directory";
import { ExploreMap, validPin } from "./explore-map";
import "@/components/manager/staff-inbox.css";
import "./location-content-panel.css";

type Fields = Record<string, string | number | boolean | null>;
type Editing = { kind: Kind; id: string | null; version: number; body: Fields; initial: string };
const geo = { latitude: null, longitude: null, maps_label: "", google_place_id: "", verification_source: "", verified_at: null };
const picture = { image_id: null, sample_image: null, image_alt: "" };
const distance = { distance_m: null, distance_basis: "walking", distance_reviewed_at: null };

export default function LocationContentPanel({ embedded=false, onHotelChange }: {
  embedded?:boolean; onHotelChange?:(hotel:LocationHotel|null)=>void;
}) {
  const formId = `location-edit-form-${useId()}`;
  const [data, setData] = useState<LocationEditorData | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null), [formError, setFormError] = useState(""), [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false);
  const dialogs = useActionDialogs(), toasts = useToasts();
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const response = await fetchPublic("/api/admin/location", { cache: "no-store" }); const body = await readResponse(response); if (!response.ok) throw new Error(body.error); setData(body.data); }
    catch (cause) { setError(userMessage(cause, "Unable to load location content.")); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const controller = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(controller); }, [load]);
  useEffect(() => {
    if (data && !error) onHotelChange?.(data.hotel?.status === "published" ? data.hotel : null);
  }, [data,error,onHotelChange]);
  const impact = (snapshot:LocationEditorData) => {
    const published = [...snapshot.places, ...snapshot.routes].filter(row => row.status === "published");
    return "All nearby places (" + snapshot.places.length + ") and route guides (" + snapshot.routes.length +
      ") will require review. " + published.length + " currently published. " +
      published.slice(0,3).map(row => "name" in row ? row.name : row.origin_name).join(", ") +
      (published.length > 3 ? " and " + (published.length-3) + " more." : "");
  };
  function open(kind: Kind, row?: ContentRow) {
    let body: Fields;
    if (row) { body = Object.fromEntries(Object.entries(row).filter(([key]) => !["id", "version", "updated_at"].includes(key))) as Fields; if (kind === "hotel") delete body.location_revision; }
    else if (kind === "category") body = { name: "", slug: "", status: "draft", sort_order: data?.categories.length ?? 0 };
    else if (kind === "place") body = { ...geo, ...picture, ...distance, name: "", description: "", category_id: data?.categories[0]?.id ?? null, featured: false, maps_search: "", location_revision: data?.hotel?.location_revision ?? 1, status: "draft", sort_order: data?.places.length ?? 0 };
    else body = { ...geo, ...picture, ...distance, distance_basis: "driving", origin_name: "", description: "", travel_mode: "driving", location_revision: data?.hotel?.location_revision ?? 1, status: "draft", sort_order: data?.routes.length ?? 0 };
    setFormError(""); setEditing({ kind, id: row?.id ?? null, version: row?.version ?? 0, body, initial: JSON.stringify(body) });
  }
  useUnsavedChanges(!!editing && JSON.stringify(editing.body) !== editing.initial);
  const change = (key: string, value: Fields[string]) => setEditing(current => current ? { ...current, body: { ...current.body, [key]: value } } : current);
  async function close() {
    if (busy || uploading) return;
    if (editing && JSON.stringify(editing.body) !== editing.initial && !(await dialogs.askConfirm({ title: "Discard changes?", message: "Your unsaved content will be lost. Uploaded images remain private in Images until used or deleted.", confirmText: "Discard changes" }))) return;
    setEditing(null); setFormError("");
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!editing || busy || uploading) return;
    const parsed = locationSaveSchema.safeParse(editing);
    if (!parsed.success) { setFormError(validationMessage(parsed.error)); return; }
    const record = parsed.data;
    if ((record.kind === "place" || record.kind === "route") && record.body.status === "published") {
      if (!data?.hotel || record.body.location_revision !== data.hotel.location_revision) {
        setFormError("Review this record against the current hotel location before publishing."); return;
      }
      if (record.kind === "place" && !data.categories.some(c => c.id === record.body.category_id && c.status === "published")) {
        setFormError("Choose a published category before publishing this place."); return;
      }
      if (!data.hotel.is_demo && (!record.body.verified_at || !record.body.verification_source || record.body.latitude === null ||
        record.body.sample_image || ("maps_search" in record.body && record.body.maps_search))) {
        setFormError("Verify coordinates, source and date. Clear demo photos and searches before publishing."); return;
      }
    }
    if (record.kind === "hotel" && data?.hotel && changesHotelPin(data.hotel,record.body)) {
      if (!(await dialogs.askConfirm({ title:"Change the hotel location?", message:impact(data) +
        " All will return to draft. Verify pins and distances before republishing.", confirmText:"Save new location" }))) return;
    }
    setBusy(true); setFormError("");
    try { const response = await fetchPublic("/api/admin/location", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) }); const body = await readResponse(response); if (!response.ok) throw new Error(body.error); setEditing(null); toasts.push({
      title:record.body.status === "published" ? "Published " + singular[record.kind].toLowerCase() : "Saved as draft",
      tone:"success", detail:body.refreshPending ? "Saved. Page refresh is delayed." : record.body.status === "draft"
        ? "This record is private." : "Location content is published separately from website copy.",
    }); await load(); }
    catch (cause) { setFormError(userMessage(cause, "Unable to save. Your changes are still in this form.")); }
    finally { setBusy(false); }
  }
  async function remove(kind: Kind, row: ContentRow) {
    if (busy || !(await dialogs.askConfirm({ title: kind === "hotel" ? "Clear the hotel location?" : `Delete this ${singular[kind].toLowerCase()}?`, message: kind === "hotel" ? "The map and address will be cleared. " + (data ? impact(data) : "") + " All will return to draft." : "This removes the content record. Uploaded images stay private and can be cleaned up in Images. Categories in use cannot be deleted.", confirmText: kind === "hotel" ? "Clear location" : "Delete", variant: "danger" }))) return;
    setBusy(true); setError("");
    try { const response = await fetchPublic("/api/admin/location", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id: row.id, version: row.version }) }); const body = await readResponse(response); if (!response.ok) throw new Error(body.error); toasts.push({ title: "Content removed", tone: "success", detail:body.refreshPending ? "Page refresh is delayed." : undefined }); await load(); }
    catch (cause) { setError(userMessage(cause, "Unable to delete this item.")); }
    finally { setBusy(false); }
  }
  async function upload(file: File | undefined) {
    if (!file || uploading) return;
    if (!file.size || file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setFormError("Choose a nonempty JPEG, PNG or WebP image, 5 MB or smaller."); return; }
    setUploading(true); setFormError("");
    try { const form = new FormData(); form.append("file", file); const response = await fetchPublic("/api/admin/location/images", { method: "POST", body: form }); const body = await readResponse(response); if (!response.ok) throw new Error(body.error); setData(current => current ? { ...current, images: [body.data, ...current.images] } : current); setEditing(current => current ? { ...current, body: { ...current.body, image_id: body.data.id, sample_image: null } } : current); }
    catch (cause) { setFormError(userMessage(cause, "Upload failed. Please try again.")); }
    finally { setUploading(false); }
  }
  async function removeImage(id: string) {
    if (busy || !(await dialogs.askConfirm({ title: "Delete this unused image?", message: "This removes the private file. Images attached to any draft or published content cannot be deleted.", confirmText: "Delete image", variant: "danger" }))) return;
    setBusy(true); setError("");
    try { const response = await fetchPublic("/api/admin/location/images", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); const body = await readResponse(response); if (!response.ok) throw new Error(body.error); toasts.push({ title: "Image deleted", tone: "success" }); await load(); }
    catch (cause) { setError(userMessage(cause, "Unable to remove image.")); }
    finally { setBusy(false); }
  }
  const d = editing?.body ?? {};
  const {latitude, longitude} = d;
  const pin = useMemo(() => validPin(latitude, longitude) ? [{
    id:"draft", label:"Proposed pin", latitude:Number(latitude), longitude:Number(longitude),
  }] : [], [latitude,longitude]);
  const locationChange = editing?.kind === "hotel" && data?.hotel && changesHotelPin(data.hotel,d);
  function field(key: string, label: string, type: "text" | "number" | "date" | "textarea" = "text", required = false, hint?: string) {
    const value = d[key] === null || d[key] === undefined ? "" : String(d[key]);
    return <label className={type === "textarea" ? "le-wide" : undefined} key={key}>{label}{type === "textarea" ? <textarea value={value} required={required} maxLength={key === "address" ? 500 : key.includes("description") ? 1500 : 1000} onChange={event => change(key, event.target.value)} /> : <input type={type} value={value} required={required} step={type === "number" ? "any" : undefined} maxLength={type === "text" ? key === "embed_url" ? 8192 : key === "verification_source" ? 1000 : 200 : undefined} onChange={event => change(key, type === "number" ? event.target.value === "" ? null : Number(event.target.value) : type === "date" ? event.target.value || null : event.target.value)} />}{hint && <small>{hint}</small>}</label>;
  }
  function select(key: string, label: string, options: [string, string][], nullable = false) { return <label key={key}>{label}<select value={String(d[key] ?? "")} onChange={event => { change(key, nullable ? event.target.value || null : event.target.value); if (key === "image_id" && event.target.value) change("sample_image", null); }}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>; }
  return <section className="location-editor si-workspace" aria-labelledby="location-editor-title">
    <ToastStack controller={toasts}/>
    <header className="si-title">
      <div>
        {embedded ? <h2 id="location-editor-title">Location &amp; places</h2> : <h1 id="location-editor-title">Location &amp; Places</h1>}
        <small>Location changes save separately from the website draft.</small>
      </div>
      <div className="si-actions">
        <a className="si-button" href="/#how-to-go" target="_blank" rel="noopener noreferrer">Guest guide <ArrowUpRight size={15}/></a>
        <button className="si-button" disabled={loading || busy} onClick={() => void load()}><RefreshCw size={15}/>Refresh</button>
      </div>
    </header>
    {error && <HavenErrorAlert title="Location content needs attention" body={error} action={<button className="si-button" disabled={loading} onClick={() => void load()}>Try again</button>}/>}
    {loading && !data ? <HavenSkeletonCard hasHeader/> : data && <fieldset className="explore-body" disabled={busy || loading || !!error}>
      <ExploreDirectory data={data} open={open} remove={remove}>
        <div className="le-images">{data.images.length ? data.images.map(image => { const used = [...data.places, ...data.routes].filter(item => item.image_id === image.id).length; return <article key={image.id} className="data-panel">{!image.deleting && <Image src={`/api/location/images/${image.id}?preview=1`} alt="Uploaded location content" width={240} height={150} unoptimized />}<p>{image.width} × {image.height} · {Math.ceil(image.bytes / 1024)} KB</p><p>{image.deleting ? "Private file cleanup pending" : used ? `Used in ${used} ${used === 1 ? "item" : "items"}` : "Unused private upload"}</p><button type="button" className="btn btn-soft" disabled={busy || used > 0} onClick={() => void removeImage(image.id)}>{image.deleting ? "Retry cleanup" : "Delete unused image"}</button></article>; }) : <div className="empty"><ImageIcon /><h3>No uploaded images.</h3><p>Upload a photo while editing a nearby place or route. Draft uploads stay private.</p></div>}</div>
      </ExploreDirectory>
    </fieldset>}
    <Modal isOpen={!!editing} onClose={() => void close()} confirmDiscard={false}
      title={editing ? `${editing.id ? "Edit" : "Add"} ${singular[editing.kind].toLowerCase()}` : "Edit content"}
      size={editing?.kind === "category" ? "md" : "lg"} className="location-edit-dialog"
      closeOnOverlayClick={!busy && !uploading} closeOnEscape={!busy && !uploading}
      footer={editing && <div className="le-form-actions">
        <button type="button" className="btn btn-soft" disabled={busy || uploading} onClick={() => void close()}>Cancel</button>
        <button type="submit" form={formId} className="btn btn-accent" disabled={busy || uploading}>
          {busy ? "Saving…" : uploading ? "Uploading…" : d.status === "published" ? "Save and publish" : "Save draft"}
        </button>
      </div>}>
      {editing && <form id={formId} className="location-form" onSubmit={event => void save(event)}>{formError && <HavenErrorAlert title="Check this entry" body={formError} />}
        <fieldset disabled={busy || uploading}><legend className="sr-only">Entry details</legend><div className="le-fields">
          {editing.kind === "route" ? field("origin_name", "Origin name", "text", true) : field("name", editing.kind === "hotel" ? "Hotel display name" : "Name", "text", true)}
          {select("status", "Publication status", [["draft", "Draft"], ["published", "Published"]])}
          {editing.body.status === "draft" && JSON.parse(editing.initial).status === "published" && <p role="status">Saving as draft removes this entry from the guest guide.</p>}
          {editing.kind !== "hotel" && field("sort_order", "Display order", "number", true, "Lowest first.")}
          {editing.kind === "category" && field("slug", "Category slug", "text", true, "Lowercase words separated by hyphens.")}
          {editing.kind === "hotel" ? <>{field("address", "Published address", "textarea")}{field("entrance_notes", "Arrival and entrance notes", "textarea")}{field("directions_title", "Directions section title", "text", true)}{field("directions_description", "Directions introduction", "textarea")}{field("nearby_title", "Nearby section title", "text", true)}{field("nearby_description", "Nearby introduction", "textarea")}<label className="le-check le-wide"><input type="checkbox" checked={d.is_demo === true} onChange={event => change("is_demo", event.target.checked)} />Label this website location as a demo (sample photos and distances)</label></> : editing.kind !== "category" && field("description", "Description / arrival guide", "textarea")}
          {editing.kind === "place" && <>{select("category_id", "Place category", [["", "Choose a category"], ...(data?.categories.map(item => [item.id, `${item.name}${item.status !== "published" ? " (draft)" : ""}`] as [string, string]) ?? [])], true)}<label className="le-check"><input type="checkbox" checked={d.featured === true} onChange={event => change("featured", event.target.checked)} />Feature this destination (replaces the current selection)</label></>}
        </div></fieldset>
        {(editing.kind === "place" || editing.kind === "route") && <details className="le-extra" open={!!d.image_id || !!d.sample_image}>
          <summary><ImageIcon size={17}/>Guide photo</summary>
          <fieldset disabled={busy || uploading}><legend className="sr-only">Guide photo</legend><div className="le-fields"><label className="le-wide">Upload a photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { void upload(event.target.files?.[0]); event.target.value = ""; }} /><small>{uploading ? "Validating and uploading…" : "JPEG, PNG or WebP · 5 MB max · 6,000 px per side · 24 MP"}</small></label>{select("image_id", "Use an uploaded image", [["", "No uploaded image"], ...(data?.images.filter(item => !item.deleting).map(item => [item.id, `Image ${item.id.slice(0, 8)} · ${item.width} × ${item.height}`] as [string, string]) ?? [])], true)}{(data?.hotel?.is_demo || !!d.sample_image) && <label>Demo photo (clear for client content)<select value={String(d.sample_image ?? "")} onChange={event => { change("sample_image", event.target.value || null); if (event.target.value) change("image_id", null); }}><option value="">No sample photo</option>{SAMPLE_IMAGES.map(name => <option key={name} value={name}>{name}</option>)}</select></label>}{field("image_alt", "Image description (alt text)", "text", false, "Describe the image accurately. Distinguish an AI concept from a photograph of a named place.")}</div>
            {locationImageUrl({ image_id: d.image_id as string | null, sample_image: d.sample_image as LocationPlace["sample_image"] }, true) && <Image className="le-photo-preview" src={locationImageUrl({ image_id: d.image_id as string | null, sample_image: d.sample_image as LocationPlace["sample_image"] }, true)!} alt={String(d.image_alt || "Selected photo preview")} width={400} height={225} unoptimized />}
          </fieldset>
        </details>}
        {locationChange && data && <p className="explore-impact" role="status"><strong>Changing the hotel pin</strong> {impact(data)}</p>}
        {editing.kind !== "category" && <fieldset disabled={busy || uploading}><legend><MapPinned size={17} aria-hidden/> Map &amp; verification</legend><div className="le-fields">{field("latitude", editing.kind === "route" ? "Origin latitude" : "Latitude", "number")}{field("longitude", editing.kind === "route" ? "Origin longitude" : "Longitude", "number")}{field("maps_label", "Google Maps place / address", "text", false, "Verified coordinates are required for real locations.")}{field("google_place_id", "Google place ID (optional)")}{field("verification_source", "Verification source URL", "text", false, "Use an HTTPS link to the verified location.")}{field("verified_at", "Location verified on", "date")}
          {editing.kind === "hotel" && field("embed_url", "Google Maps embed URL", "text", false, "In Google Maps, choose Share → Embed a map and copy only the URL from src.")}
          {editing.kind === "route" && select("travel_mode", "Navigation mode", [["driving", "Driving"], ["walking", "Walking"], ["transit", "Public transport"], ["bicycling", "Cycling"]])}
          {editing.kind === "place" && (data?.hotel?.is_demo || !!d.maps_search) && field("maps_search", "Demo category search (optional)", "text", false, "Clear before publishing a real location.")}
          {editing.kind !== "hotel" && <label className="le-check le-wide"><input type="checkbox" checked={d.location_revision === data?.hotel?.location_revision} onChange={event => change("location_revision", event.target.checked ? data?.hotel?.location_revision ?? 1 : 0)} />Reviewed for {data?.hotel?.address || "the current hotel location"}</label>}
        </div>
          {pin.length ? <div className="explore-mini si-workspace"><ExploreMap points={pin} selected="draft"/></div>
            : (latitude != null || longitude != null) && <p role="status">Enter a valid latitude and longitude to preview the pin.</p>}
        </fieldset>}
        {(editing.kind === "place" || editing.kind === "route") && <details className="le-extra" open={d.distance_m != null}>
          <summary><Route size={17}/>Distance</summary>
          <fieldset disabled={busy || uploading}><legend className="sr-only">Distance</legend><div className="le-fields">{field("distance_m", "Distance in metres", "number")}{select("distance_basis", "Distance basis", [["walking", "Walking"], ["driving", "Driving"], ["straight_line", "Straight-line"]])}{field("distance_reviewed_at", "Distance reviewed on", "date")}</div><p>Leave blank if unknown.</p></fieldset>

        </details>}
        {editing.kind !== "category" && <div className="le-guest">
          <small>{d.status === "published" ? "Guest preview" : "Private draft"}</small>
          <strong>{String(d.name || d.origin_name || "Untitled")}</strong>
          {(d.description || d.address) && <p>{String(d.description || d.address)}</p>}
          {d.distance_m != null && <small>{Number(d.distance_m).toLocaleString()} m · {String(d.distance_basis).replace("_"," ")}</small>}
        </div>}
      </form>}
    </Modal>{dialogs.view}
  </section>;
}
