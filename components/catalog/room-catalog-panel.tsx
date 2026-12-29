"use client";

import Image from "next/image";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";

import { useInitialLoad } from "@/hooks/use-initial-load";
import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ArrowUpDown, BedDouble, Building2, CalendarRange, Check, ChevronLeft, ChevronRight, Coffee, Eye, ImagePlus, Images, ListFilter, Loader2, Plus, RefreshCw, Search, Star, Trash2, Upload, X } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { StudioCard, StudioDetail, peso } from "./room-studio";
import { HavenSelect } from "@/components/ui/haven-select";
import "@/components/manager/staff-inbox.css";
import "@/components/admin/spaces.css";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { RoomTypeDetailsBody } from "@/components/booking/room-details";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import { canProposeRoomTypeRate, canSetRoomTypeRate } from "@/lib/permissions";
import { daysLabel, nightlyRates, stayTotal, type RatePlan } from "@/lib/rate-plans";
import { canApprovePredictiveRates } from "@/lib/analytics/access";
import { ROOM_TYPE_COLORS } from "@/lib/room-type-badge";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { ModalRows, SideSlip, SideTicket } from "@/components/ui/modal-parts";
import type { Role } from "@/lib/types";
import type { AvailableRoomType } from "@/lib/booking";
import RoomRosterPanel from "@/components/manager/room-roster-panel";
import { BreakfastOffers } from "@/components/catalog/breakfast-offers";
import "@/components/catalog/haven-services.css";
import "./room-studio-tools.css";

export type Proposal = { decided_at?: string | null; decision_reason?: string | null; id: string; proposed_rate: number; reason: string; status: string; created_at: string };
type PlanDraft = { name: string; startDate: string; endDate: string; days: string[]; nightlyRate: string; reason: string };
const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const dateValue = (days: number) => shiftDate(analyticsDay(new Date()), days);
const emptyPlanDraft = (): PlanDraft => ({ name: "", startDate: dateValue(1), endDate: dateValue(7), days: [...DAY_OPTIONS], nightlyRate: "", reason: "" });
export type RoomType = {
  room_rate_plans?: { status: string }[];
  id: string;
  name: string;
  description: string;
  max_guests: number;
  beds: string;
  size_sqm: number | null;
  amenities: unknown;
  base_rate: number;
  active: boolean;
  archived_at?: string | null;
  archive_reason?: string | null;
  version: number;
  photo_urls: string[];
  badge_color_key: string | null;
  physicalRooms?: number;
  activeRooms?: number;
  room_rate_proposals?: Proposal[] | null;
};
type Draft = { name: string; description: string; maxGuests: string; beds: string; sizeSqm: string; amenities: string; baseRate: string; active: boolean; badgeColorKey: string | null; reason: string; acknowledgeAmenities: boolean };

const amenityList = (value: unknown) => (Array.isArray(value) ? value.map((x) => String(x)).join(", ") : "");
const amenityArray = (value: unknown) => (Array.isArray(value) ? value.map((x) => String(x)) : []);
const pendingOf = (t: RoomType) => (Array.isArray(t.room_rate_proposals) ? t.room_rate_proposals.find((p) => p.status === "pending") : undefined);
const reasonCheck = (value: string) => (String(value ?? "").trim().length < 3 ? "Enter a reason (at least 3 characters)." : null);
// Why a type is not public — mirrors the server-side activation gates.
const publishHint = (t: RoomType) => (pendingOf(t) ? "Rate approval pending — publish after Owner/Admin decision." : Number(t.base_rate) === 0 ? "Nightly rate required before it can be published." : "Unpublished — guests cannot see or book this type.");
// The preview shows exactly what a guest sees, so it is fed the same shape the
// booking search produces (rate as a 1-night stand-in for the booking context).
const previewRoom = (t: RoomType): AvailableRoomType => ({
  id: t.id, name: t.name, description: t.description, maxGuests: Number(t.max_guests || 1), beds: String(t.beds ?? ""),
  sizeSqm: t.size_sqm ?? null, amenities: amenityArray(t.amenities),
  nightlyRate: Number(t.base_rate || 0), nights: 1, subtotal: Number(t.base_rate || 0),
  availableUnits: t.physicalRooms ?? 0, photos: Array.isArray(t.photo_urls) ? t.photo_urls : [],
});

function draftFrom(t: RoomType): Draft {
  return {
    name: t.name,
    description: t.description,
    maxGuests: String(t.max_guests),
    beds: t.beds,
    sizeSqm: t.size_sqm ? String(t.size_sqm) : "",
    amenities: amenityList(t.amenities),
    baseRate: String(t.base_rate),
    active: t.active,
    badgeColorKey: t.badge_color_key ?? null,
    reason: "",
    acknowledgeAmenities: false,
  };
}
const emptyDraft = (): Draft => ({ name: "", description: "", maxGuests: "2", beds: "", sizeSqm: "", amenities: "", baseRate: "", active: false, badgeColorKey: null, reason: "", acknowledgeAmenities: false });
// A color is claimable when no OTHER type in the reservation scope holds it:
// active types and types with a pending rate proposal (a proposal is a type on
// its way live). The type being edited keeps its own.
const colorOwner = (items: RoomType[], key: string, editingId?: string) =>
  items.find((item) => item.badge_color_key === key && item.id !== editingId && (item.active || pendingOf(item)));
const colorName = (key: string | null | undefined) => (key ? key[0].toUpperCase() + key.slice(1) : "None");

export default function RoomCatalogPanel({ role }: { role: Role }) {
  const dialogs = useActionDialogs();
  const canSetRate = canSetRoomTypeRate(role);
  const canPropose = canProposeRoomTypeRate(role);
  const canArchive = role === "owner" || role === "admin";
  const [rosterType, setRosterType] = useState<string | null>(null);
  const [items, setItems] = useState<RoomType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [breakfast, setBreakfast] = useState(false);
  const [editing, setEditing] = useState<RoomType | null>(null); // null + draft open = create mode
  const [draft, setDraft] = useState<Draft | null>(null);
  const [photoType, setPhotoType] = useState<RoomType | null>(null); // photo manager target
  const [photoDraft, setPhotoDraft] = useState<string[] | null>(null);
  const [preview, setPreview] = useState<RoomType | null>(null);
  const [planType, setPlanType] = useState<RoomType | null>(null); // rate-plan manager target
  const [plans, setPlans] = useState<RatePlan[] | null>(null); // null = loading
  const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const feedback = useToasts();
  const [error, setError] = useState("");
  const [fields, setFields] = useState<FormFieldErrors>({});
  const [dialogError, setDialogError] = useState("");
  const fieldError = (field: string, message: string, id: string) => { setFields({ [field]: message }); requestAnimationFrame(() => document.getElementById(id)?.focus()); };
  const fileRef = useRef<HTMLInputElement>(null);
  const createFileRef = useRef<HTMLInputElement>(null);
  const [createPhotos, setCreatePhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState(false);
  const [createDragOver, setCreateDragOver] = useState(false);
  const keepCreatePhotos = useRef(false); // true after a successful create — the photos belong to the new type now

  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { if ((tone === "error" || tone === "warning") && (draft || planType || photoType)) { setDialogError(message); return; } feedback.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); };
  const [view, setView] = useState("all");
  const [sort, setSort] = useState("name");
  const [selection, select] = useState<{ id: string; index: number } | null>(null);
  const selected = items.find(item => item.id === selection?.id);
  const planSequence = useRef(0);
  const [planError, setPlanError] = useState("");
  const request = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const id = ++request.current;
    setLoading(true);
    try {
      const response = await fetchPublic("/api/catalog/room-types", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted || id !== request.current) return;
      if (!response.ok || !Array.isArray(body.data)) {
        setError(userMessage(body.error, "Unable to load the room catalog."));
        return;
      }
      setItems(body.data);
      setError("");
    } catch {
      if (!signal?.aborted && id === request.current) setError("Unable to reach the room catalog. Refresh to try again.");
    } finally {
      if (!signal?.aborted && id === request.current) setLoading(false);
    }
  }, []);
  useInitialLoad(load);

  const groups = useMemo(() => ({
    all: items.filter(item => !item.archived_at),
    published: items.filter(item => item.active && !item.archived_at),
    unpublished: items.filter(item => !item.active && !item.archived_at),
    pending: items.filter(item => !item.archived_at && (pendingOf(item) || item.room_rate_plans?.length)),
    archived: items.filter(item => item.archived_at),
  }), [items]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groups[view as keyof typeof groups].filter(item =>
      [item.name, item.description, item.beds, item.max_guests, item.base_rate, item.size_sqm, item.amenities]
        .join(" ").replaceAll("_", " ").toLowerCase().includes(term))
      .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) :
        (Number(a.base_rate) - Number(b.base_rate)) * (sort === "low" ? 1 : -1));
  }, [groups, search, sort, view]);
  const openEditor = (item: RoomType) => { setDialogError(""); setFields({});  setEditing(item); setDraft(draftFrom(item)); };
  const openCreate = () => { setDialogError(""); setFields({});  setEditing(null); setDraft(emptyDraft()); setCreatePhotos([]); setPhotoError(false); keepCreatePhotos.current = false; };
  // Closing the create modal: if the type was never created, its uploaded photos
  // are orphans in storage — remove them best-effort. After a successful create
  // keepCreatePhotos suppresses the cleanup so attached photos survive.
  const closeEditor = () => {
    if (uploading) return;
    if (!editing && draft && !keepCreatePhotos.current) for (const url of createPhotos) void deletePhoto(url);
    if (!editing) { setCreatePhotos([]); setPhotoError(false); keepCreatePhotos.current = false; }
    setEditing(null); setDraft(null);
  };
  const openPhotos = (item: RoomType) => { setDialogError(""); setFields({});  setPhotoType(item); setPhotoDraft(Array.isArray(item.photo_urls) ? [...item.photo_urls] : []); };
  const closePhotos = () => { if (uploading) return; setPhotoType(null); setPhotoDraft(null); };

  // Rate plans: dated overlays on base rate — weekend/seasonal/holiday pricing.
  // Manager proposes, Owner/Admin approve, anyone here can retire. Plans price
  // FUTURE bookings only; confirmed bookings keep their agreed rates.
  const loadPlans = async (id: string) => {
    const seq = ++planSequence.current;
    setPlanError(""); setPlans(null);
    const response = await fetchPublic(`/api/catalog/room-types/${id}/rate-plans`, { cache: "no-store" });
    const body = await readResponse(response);
    if (seq !== planSequence.current) return;
    if (!response.ok || !Array.isArray(body.data)) {
      setPlanError(userMessage(body.error, "Unable to load rate plans."));
      return;
    }
    const rows: RatePlan[] = body.data;
    setPlans(rows);
    const pending = rows.filter(p => p.status === "pending").map(({status}) => ({status}));
    setItems(previous => previous.map(item => item.id === id ? {...item, room_rate_plans: pending} : item));
  };
  const openPlans = (item: RoomType) => {
    setDialogError(""); setFields({}); setPlanType(item); setPlanDraft(null);
    return loadPlans(item.id);
  };
  const proposePlan = async () => {
    if (!planType || !planDraft) return;
    setFields({});
    if (planDraft.name.trim().length < 3) { fieldError("planName", "Please enter a plan name with at least 3 characters.", "rp-name"); return; }
    if (!planDraft.days.length) { notify("Choose at least one day of the week.", "warning"); return; }
    if (!planDraft.nightlyRate.trim() || !Number.isFinite(Number(planDraft.nightlyRate)) || Number(planDraft.nightlyRate) < 0) { fieldError("planRate", "Please enter a valid nightly rate.", "rp-rate"); return; }
    if (planDraft.reason.trim().length < 3) { fieldError("planReason", "Please enter a reason with at least 3 characters.", "rp-reason"); return; }
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/catalog/room-types/${planType.id}/rate-plans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: planDraft.name.trim(), startDate: planDraft.startDate, endDate: planDraft.endDate,
          days: planDraft.days, nightlyRate: Number(planDraft.nightlyRate), reason: planDraft.reason.trim(),
        }),
      });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? "Unable to submit the rate plan.", body.outcome === "unknown" ? "warning" : "error"); return; }
      notify(`Rate plan for ${planType.name} sent for approval.`);
      setPlanDraft(null);
      await loadPlans(planType.id);
    } finally { setBusy(false); }
  };
  const reviewPlan = async (plan: RatePlan, decision: "approve" | "reject") => {
    if (!planType) return;
    const reason = await dialogs.askPrompt({
      title: decision === "approve" ? `Approve ${plan.name}?` : `Reject ${plan.name}?`,
      message: plan.reason ? `Why it was proposed: “${plan.reason}”` : undefined,
      label: "Your reason",
      multiline: true, rows: 3,
      submitText: decision === "approve" ? "Approve plan" : "Reject plan",
      variant: decision === "approve" ? "default" : "danger",
      aside: () => <><h3>The rate plan</h3><SideSlip title={planType.name} sub={`${plan.start_date} to ${plan.end_date}`} lines={[{ label: daysLabel(plan.days_of_week), value: peso(plan.nightly_rate), hot: true }]} /><p>{decision === "approve" ? "New bookings use this price." : "This price will not be used."}</p></>,
      required: true,
      validation: reasonCheck,
    });
    if (reason == null || reason.trim() === "") return;
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/catalog/rate-plans/${plan.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason: reason.trim() }),
      });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? "Unable to review the rate plan.", body.outcome === "unknown" ? "warning" : "error"); return; }
      notify(decision === "approve" ? `${plan.name} is live — it prices future bookings from ${plan.start_date}.` : `${plan.name} rejected.`);
      await loadPlans(planType.id);
    } finally { setBusy(false); }
  };
  const retirePlan = async (plan: RatePlan) => {
    if (!planType) return;
    const reason = await dialogs.askPrompt({
      title: `Stop using ${plan.name}?`,
      message: "New bookings will not use this price. Bookings already made keep theirs.",
      label: "Reason",
      multiline: true, rows: 3,
      submitText: "Stop using it",
      variant: "danger",
      aside: () => <><h3>The rate plan</h3><SideSlip title={planType.name} sub={`${plan.start_date} to ${plan.end_date}`} lines={[{ label: plan.name, note: "Will be stopped", value: peso(plan.nightly_rate), hot: true }]} /></>,
      required: true,
      validation: reasonCheck,
    });
    if (reason == null || reason.trim() === "") return;
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/catalog/rate-plans/${plan.id}/retire`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? "Unable to retire the rate plan.", body.outcome === "unknown" ? "warning" : "error"); return; }
      notify(`${plan.name} retired.`);
      await loadPlans(planType.id);
    } finally { setBusy(false); }
  };

  const set = <K extends keyof Draft,>(key: K, value: Draft[K]) => setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  const setPhotos = (next: string[]) => setPhotoDraft((prev) => (prev == null ? prev : next));

  const addUrl = async () => {
    if (photoDraft == null) return;
    if (photoDraft.length >= 24) { notify("A room type can hold up to 24 photos.", "warning"); return; }
    const url = await dialogs.askPrompt({
      title: "Add a photo from a link",
      submitText: "Add photo",
      label: "Image URL",
      placeholder: "https://example.com/room-photo.jpg",
      inputType: "text",
      required: true,
      validation: (value) => { const s = String(value ?? "").trim(); if (!s) return "Paste an image URL."; try { new URL(s); return null; } catch { return "That is not a valid image URL."; } },
    });
    const trimmed = (url ?? "").trim();
    if (!trimmed) return;
    setPhotos([...photoDraft, trimmed]);
  };

  // Best-effort storage cleanup for a photo abandoned before the type existed.
  const deletePhoto = (url: string) => { void fetchPublic("/api/catalog/photos", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }).catch(() => {}); };

  // Shared upload — same rules the server enforces (JPEG/PNG/WebP, ≤5 MB).
  const uploadPhoto = async (file: File): Promise<string | null> => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { notify("Only JPEG, PNG, or WebP images are supported.", "warning"); return null; }
    if (file.size > 5 * 1024 * 1024) { notify("Image must be 5 MB or smaller.", "warning"); return null; }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetchPublic("/api/catalog/photos", { method: "POST", body: form });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? "Upload failed.", body.outcome === "unknown" ? "warning" : "error"); return null; }
      return body.url as string;
    } finally { setUploading(false); }
  };

  const onPickFile = async (file: File | undefined) => {
    if (!file || photoDraft == null || uploading) return;
    if (photoDraft.length >= 24) { notify("A room type can hold up to 24 photos.", "warning"); return; }
    const url = await uploadPhoto(file);
    if (url) setPhotos([...photoDraft, url]);
    if (fileRef.current) fileRef.current.value = "";
  };

  // Create-modal uploads go straight to storage (upload-first, delete-on-abandon):
  // the previews are the persisted public URLs the RPC stores with the new type.
  const onPickCreateFiles = async (files: FileList | null | undefined) => {
    if (!files?.length || uploading) return;
    let next = [...createPhotos];
    for (const file of Array.from(files)) {
      if (next.length >= 24) { notify("A room type can hold up to 24 photos.", "warning"); break; }
      const url = await uploadPhoto(file);
      if (url) { next = [...next, url]; setCreatePhotos(next); }
    }
    if (createFileRef.current) createFileRef.current.value = "";
    setPhotoError(false);
  };

  const removeCreatePhoto = (index: number) => {
    deletePhoto(createPhotos[index]); // dropped before creation — clean the orphan now
    setCreatePhotos(createPhotos.filter((_, i) => i !== index));
  };

  // Photos persist through the same audited, version-checked update as any other
  // edit — the type's other fields are sent back unchanged.
  const savePhotos = async () => {
    if (!photoType || photoDraft == null || uploading || busy) return;
    const reason = await dialogs.askPrompt({
      title: `Save the photos of ${photoType.name}?`,
      label: "What did you change?",
      submitText: "Save photos",
      multiline: true, rows: 3,
      required: true,
      validation: reasonCheck,
    });
    if (reason == null || reason.trim() === "") return;
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/catalog/room-types/${photoType.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: photoType.description,
          maxGuests: Number(photoType.max_guests),
          beds: String(photoType.beds),
          sizeSqm: photoType.size_sqm ?? null,
          amenities: amenityArray(photoType.amenities),
          baseRate: Number(photoType.base_rate),
          active: photoType.active,
          badgeColorKey: photoType.badge_color_key ?? null,
          photoUrls: photoDraft,
          reason: reason.trim(),
          version: photoType.version,
        }),
      });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? "Unable to save the photo changes.", body.outcome === "unknown" ? "warning" : "error"); await load(); return; }
      notify(`Photos for ${photoType.name} saved.`);
      closePhotos();
      await load();
    } finally { setBusy(false); }
  };

  const save = async () => {
    if (!draft || uploading || busy) return;
    const creating = !editing;
    if (creating && draft.name.trim().length < 3) { fieldError("name", "Please enter a room type name with at least 3 characters.", "rt-name"); return; }
    if (creating && !draft.badgeColorKey) { notify("Choose a badge color for this room type.", "warning"); return; }
    if (creating && createPhotos.length === 0) { setPhotoError(true); notify("At least one room photo is required.", "warning"); return; }
    if (draft.reason.trim().length < 3) { fieldError("reason", "Please enter a reason for this change.", "rt-reason"); return; }
    setBusy(true);
    try {
      const payload = {
        ...(creating ? { name: draft.name.trim(), photoUrls: createPhotos } : {}),
        description: draft.description.trim(),
        maxGuests: Number(draft.maxGuests),
        beds: draft.beds.trim(),
        sizeSqm: draft.sizeSqm ? Number(draft.sizeSqm) : null,
        amenities: draft.amenities.split(",").map((x) => x.trim()).filter(Boolean),
        baseRate: Number(draft.baseRate || 0),
        active: draft.active,
        acknowledgeAmenities: draft.acknowledgeAmenities,
        badgeColorKey: draft.badgeColorKey,
        reason: draft.reason.trim(),
        ...(!creating ? { version: editing!.version } : {}),
      };
      const response = await fetchPublic(creating ? "/api/catalog/room-types" : `/api/catalog/room-types/${editing!.id}`, {
        method: creating ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? (creating ? "Unable to create the room type." : "Unable to save the room type."), body.outcome === "unknown" ? "warning" : "error"); return; }
      notify(creating ? `${draft.name.trim()} created.` : `${editing!.name} updated.`);
      if (creating) keepCreatePhotos.current = true; // photos now belong to the type — skip abandon cleanup
      closeEditor();
      await load();
    } finally { setBusy(false); }
  };

  const proposeRate = async (item: RoomType) => {
    if (!canPropose || pendingOf(item) || busy) return;
    const data = await dialogs.askForm({
      title: `What should ${item.name} cost?`,
      description: "The price changes only after the Owner or Admin approves it.",
      fields: [
        { key: "rate", label: "New price per night", type: "money", required: true, min: 0, step: 0.01, validation: value => String(value).trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 ? null : "Enter a valid rate." },
        { key: "reason", label: "Why change it?", type: "textarea", required: true, validation: value => reasonCheck(String(value)) },
      ],
      submitText: "Send for approval",
      aside: values => <><h3>What the approver sees</h3><SideSlip title={item.name} sub="Price per night" lines={[
        { label: "Now", value: peso(item.base_rate) }, { label: "Proposed", note: String(values.reason).trim() || undefined, value: values.rate === "" ? "No price yet" : peso(Number(values.rate)), hot: true },
      ]} /></>,
    });
    if (!data) return;
    const amount = Number(data.rate), reason = String(data.reason);
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/catalog/room-types/${item.id}/rate-proposal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rate: amount, reason: reason.trim(), version: item.version }),
      });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? "Unable to submit the rate proposal.", body.outcome === "unknown" ? "warning" : "error"); return; }
      notify(`Rate proposal for ${item.name} sent for approval.`);
      await load();
    } finally { setBusy(false); }
  };

  const archiveType = async (item: RoomType) => {
    const reason = await dialogs.askPrompt({ title: `Archive ${item.name}?`, message: "Guests can no longer book this type. Its history stays available. Upcoming stays and holds must be moved first.", aside: value => <><h3>After archiving</h3><SideTicket to={item.name} level="Archived" tone="bad" text={value} empty="Your reason shows here" /></>, label: "Reason", submitText: "Archive room type", variant: "danger", required: true, multiline: true, rows: 3, validation: reasonCheck });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/catalog/room-types/${item.id}/archive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: item.version, reason: reason.trim() }) });
      const result = await readResponse(response);
      notify(response.ok ? `${item.name} archived. History has been retained.` : result.error ?? "Unable to archive this type.", response.ok ? "success" : "error");
      if (response.ok) { select(null); await load(); }
    } catch { notify("Unable to reach the room catalog. Try again.", "warning"); }
    finally { setBusy(false); }
  };

  const reviewProposal = async (item: RoomType, proposal: Proposal, decision: "approve" | "reject") => {
    const reason = await dialogs.askPrompt({
      title: decision === "approve" ? "Approve this price?" : "Reject this price?",
      message: `Why it was proposed: “${proposal.reason}”`
        + (decision === "approve" && !item.active ? ` Approving sets the rate and publishes the room type with its ${colorName(item.badge_color_key)} badge.` : ""),
      label: "Your reason",
      multiline: true, rows: 3,
      submitText: decision === "approve" ? "Approve price" : "Reject price",
      variant: decision === "approve" ? "default" : "danger",
      aside: () => <><h3>Price per night</h3><SideSlip title={item.name} sub={`Badge color: ${colorName(item.badge_color_key)}`} lines={[{ label: "Now", value: peso(item.base_rate) }, { label: decision === "approve" ? "New price" : "Rejected", value: peso(proposal.proposed_rate), hot: true }]} /></>,
      required: true,
      validation: reasonCheck,
    });
    if (reason == null || reason.trim() === "") return;
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/catalog/room-types/rate-proposals/${proposal.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason: reason.trim() }),
      });
      const body = await readResponse(response);
      if (!response.ok) { notify(body.error ?? "Unable to review the rate proposal.", body.outcome === "unknown" ? "warning" : "error"); return; }
      notify(decision === "approve"
        ? (item.active ? `Rate for ${item.name} set to ${peso(proposal.proposed_rate)}.` : `${item.name} published with its ${colorName(item.badge_color_key)} badge — rate set to ${peso(proposal.proposed_rate)}.`)
        : `Rate proposal for ${item.name} rejected.`);
      await load();
    } finally { setBusy(false); }
  };

  const openPreview = (room: RoomType) => { setDialogError(""); setPreview(room); };
  const filters = [
    {value: "all", label: "All"}, {value: "published", label: "Published"}, {value: "pending", label: "Pending"},
    {value: "unpublished", label: "Unpublished"}, {value: "archived", label: "Archived"},
  ];
  return (
    <div className="workspace-body-inner si-workspace hs room-studio">
      <header className="si-title">
        <h1>Room types &amp; photos</h1>
        <div className="si-actions">
          <div className="rs-switch" role="group" aria-label="View">
            <button type="button" aria-pressed={!breakfast} onClick={() => setBreakfast(false)}><BedDouble size={16}/>Rooms</button>
            <button type="button" aria-pressed={breakfast} onClick={() => setBreakfast(true)}><Coffee size={16}/>Breakfast</button>
          </div>
          <button type="button" className="si-button rs-refresh" onClick={() => void load()} disabled={loading} aria-label="Refresh" title="Refresh catalog">
            <RefreshCw size={16} className={loading ? "spin" : ""}/>
          </button>
          {!breakfast && <button type="button" className="si-button primary" onClick={openCreate} disabled={loading || !!error}>
            <Plus size={16}/><span>Add room type</span>
          </button>}
        </div>
      </header>
      {!breakfast && <div className="rs-toolbar">
        <div className="rs-filters" role="group" aria-label="Catalog filters">
          {filters.map(({ value, label }) => <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>)}
        </div>
        <HavenSearchInput value={search} onValueChange={setSearch} debounceMs={120} label="Search room types" placeholder="Search rooms"/>
        <HavenSelect ariaLabel="Room filter" className="rs-filter" value={view} onChange={setView} options={filters} leadingIcon={<ListFilter size={15}/>}/>
        <HavenSelect ariaLabel="Sort room types" className="rs-sort" value={sort} onChange={setSort} leadingIcon={<ArrowUpDown size={16}/>}
          options={[{value: "name",label: "Name"}, {value: "low",label: "Lowest rate"}, {value: "high",label: "Highest rate"}]}/>
      </div>}
      {loading ? <div className="rs-empty" role="status"><Loader2 className="spin"/>Loading rooms…</div> :
        error ? <div className="rs-empty" role="alert"><Building2/><h2>Catalog unavailable</h2><p>{error}</p>
          <button className="si-button" onClick={() => void load()}>Try again</button></div> :
        breakfast ? <BreakfastOffers role={role} rooms={items.filter(item => !item.archived_at)}/> :
        visible.length ? <div className="rs-grid">
          {visible.map(room => <StudioCard key={room.id} room={room} pending={pendingOf(room)}
            preview={() => openPreview(room)} photos={() => openPhotos(room)} plans={() => void openPlans(room)}
            details={index => select({ id: room.id, index })}/>)}
        </div> : <div className="rs-empty" role="status"><Search/><h2>{items.length ? "No room types match" : "No room types yet"}</h2>
          {(view !== "all" || search) && <button className="si-button" onClick={() => {setSearch(""); setView("all");}}>Clear filters</button>}
        </div>}
      {selected && selection && !error && !draft && !preview && !photoType && !planType && !rosterType &&
        <StudioDetail key={selected.id} room={selected} index={selection.index} close={() => select(null)}
          preview={() => openPreview(selected)} photos={() => openPhotos(selected)} plans={() => void openPlans(selected)}
          pending={pendingOf(selected)} hint={selected.active ? undefined : publishHint(selected)}
          edit={() => openEditor(selected)} roster={() => setRosterType(selected.name)} busy={loading || busy}
          archive={canArchive ? () => void archiveType(selected) : undefined}
          propose={canPropose ? () => void proposeRate(selected) : undefined}
          review={canSetRate && pendingOf(selected) ? decision => void reviewProposal(selected, pendingOf(selected)!, decision) : undefined}/>}
      <ToastStack controller={feedback} />
      {dialogs.view}
      {rosterType !== null && <RoomRosterPanel initialType={rosterType} onClose={() => { setRosterType(null); void load(); }} />}

      {planType && (
        <Modal key={planDraft ? "new-plan" : "plans"} isOpen className="studio-tools" size="lg"
          title={planDraft ? "Propose rate plan" : "Rate plans"}
          description={`${planType.name} · ${peso(planType.base_rate)} base rate per night`}
          onClose={() => {
            if (busy) return;
            setDialogError(""); setFields({});
            if (planDraft) setPlanDraft(null);
            else { planSequence.current++; setPlanType(null); setPlans(null); }
          }}
          showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}
          footer={<>
            <ModalCloseButton disabled={busy}>{planDraft ? "Cancel" : "Close"}</ModalCloseButton>
            {!planError && plans && (planDraft
              ? <button className="btn btn-accent" form="studio-plan" type="submit" disabled={busy}>{busy && <Loader2 className="spin" size={16}/>}Send for approval</button>
              : canPropose && <button className="btn btn-accent" type="button" disabled={busy} onClick={() => { setDialogError(""); setFields({}); setPlanDraft(emptyPlanDraft()); }}><Plus size={16}/> Propose rate plan</button>)}
          </>}>
          {planError ? <div className="rst-empty"><p role="alert">{planError}</p><button className="btn btn-soft" type="button" onClick={() => void loadPlans(planType.id)}><RefreshCw size={16}/>Retry</button></div>
          : !plans ? <div className="rst-empty" role="status"><Loader2 className="spin"/>Loading rate plans…</div>
          : planDraft ? (
            <form id="studio-plan" className="rst-stack" onSubmit={event => { event.preventDefault(); void proposePlan(); }}>
              <StudioError message={dialogError}/>
              <div className="rst-pair">
                <label className="rst-field" htmlFor="rp-name">Plan name
                  <input id="rp-name" className="form-input" type="text" value={planDraft.name} maxLength={80} onChange={e => setPlanDraft({ ...planDraft, name: e.target.value })} placeholder="Holiday weekend" {...formFieldProps(fields, "planName", "catalog")} />
                  <FormFieldError errors={fields} field="planName" prefix="catalog"/>
                </label>
                <label className="rst-field" htmlFor="rp-rate">Rate / night (₱)
                  <input id="rp-rate" className="form-input" type="number" min={0} max={10000000} step="0.01" required value={planDraft.nightlyRate} onChange={e => setPlanDraft({ ...planDraft, nightlyRate: e.target.value })} placeholder={String(planType.base_rate)} {...formFieldProps(fields, "planRate", "catalog")}/>
                  <FormFieldError errors={fields} field="planRate" prefix="catalog"/>
                </label>
              </div>
              <div className="rst-pair">
                <label className="rst-field" htmlFor="rp-start">Start date
                  <input id="rp-start" className="form-input" type="date" required min={dateValue(0)} value={planDraft.startDate} onChange={e => setPlanDraft({ ...planDraft, startDate: e.target.value })}/>
                </label>
                <label className="rst-field" htmlFor="rp-end">End date
                  <input id="rp-end" className="form-input" type="date" required min={planDraft.startDate} value={planDraft.endDate} onChange={e => setPlanDraft({ ...planDraft, endDate: e.target.value })}/>
                </label>
              </div>
              <fieldset className="rst-group">
                <legend>Days of week</legend>
                <div className="rst-days">
                  {DAY_OPTIONS.map(day => (
                    <label key={day}>
                      <input type="checkbox" checked={planDraft.days.includes(day)}
                        onChange={e => setPlanDraft({ ...planDraft, days: e.target.checked ? [...planDraft.days, day] : planDraft.days.filter(d => d !== day) })}/>
                      {day}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="rst-field" htmlFor="rp-reason">Reason
                <textarea id="rp-reason" className="form-input" rows={2} maxLength={500} value={planDraft.reason} onChange={e => setPlanDraft({ ...planDraft, reason: e.target.value })} {...formFieldProps(fields, "planReason", "catalog")}/>
                <FormFieldError errors={fields} field="planReason" prefix="catalog"/>
              </label>
              <div className="rst-compare" aria-live="polite">
                <div>Base rate<strong>{peso(planType.base_rate)}</strong></div>
                <ChevronRight aria-hidden="true"/>
                <div>{planDraft.days.length === 7 ? "Every night" : DAY_OPTIONS.filter(d => planDraft.days.includes(d)).join(", ") || "Choose days"}<strong>{planDraft.nightlyRate ? peso(planDraft.nightlyRate) : "Not set"}</strong></div>
              </div>
              <small>Only future bookings change. The narrowest matching date range takes priority.</small>
            </form>
          ) : (
            <div className="rst-stack">
              <StudioError message={dialogError}/>
              {!plans.length ? <div className="rst-empty"><CalendarRange/><strong>No rate plans yet</strong>Every night uses the base rate.</div> : <>
                <p className="rst-note">Only future bookings change. The narrowest matching date range takes priority.</p>
                {plans.map(plan => (
                  <article className="rst-plan" key={plan.id}>
                    <div className="rst-plan-head">
                      <div><h3>{plan.name}</h3><span>{plan.start_date} – {plan.end_date} · {daysLabel(plan.days_of_week)}</span></div>
                      <strong>{peso(plan.nightly_rate)}<small> / night</small></strong>
                    </div>
                    <div className="rst-flex">
                      <StatusBadge status={plan.status === "retired" ? "inactive" : plan.status} label={plan.status[0].toUpperCase() + plan.status.slice(1)}/>
                      {plan.created_from_analytics && <span>Predictive recommendation{plan.status === "pending" && !canApprovePredictiveRates(role) && " · Owner review"}</span>}
                    </div>
                    {plan.status === "pending" && plan.reason && <p>{plan.reason}</p>}
                    {plan.status !== "pending" && (plan.reason || plan.decision_reason || plan.decided_at) && <details>
                      <summary>Decision history</summary>
                      {plan.reason && <p>Proposed · {plan.reason}</p>}
                      {plan.decided_at && <p>{new Date(plan.decided_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" })}</p>}
                      {plan.decision_reason && <p>{plan.decision_reason}</p>}
                    </details>}
                    {plan.status === "pending" && canSetRate && (!plan.created_from_analytics || canApprovePredictiveRates(role)) && (
                      <div className="rst-flex">
                        <button type="button" disabled={busy} className="btn btn-soft danger-action" onClick={() => void reviewPlan(plan, "reject")}><X size={16}/> Reject</button>
                        <button type="button" disabled={busy} className="btn btn-accent" onClick={() => void reviewPlan(plan, "approve")}><Check size={16}/> Approve</button>
                      </div>
                    )}
                    {plan.status === "active" && <div className="rst-flex">
                      <button type="button" disabled={busy} className="btn btn-soft danger-action" onClick={() => void retirePlan(plan)} title="Stop pricing future nights">Retire</button>
                    </div>}
                  </article>
                ))}
              </>}
            </div>
          )}
        </Modal>
      )}

      {photoType && photoDraft != null && (
        <Modal isOpen onClose={closePhotos} title={`Manage photos — ${photoType.name}`} className="studio-tools"
          showCloseButton={!busy && !uploading} closeOnEscape={!busy && !uploading} closeOnOverlayClick={!busy && !uploading}
          unsaved={JSON.stringify(photoType.photo_urls ?? []) !== JSON.stringify(photoDraft)}
          size="xl" footer={<>
            <ModalCloseButton disabled={busy || uploading}>Cancel</ModalCloseButton>
            <button type="button" className="btn btn-accent" onClick={savePhotos} disabled={busy || uploading || JSON.stringify(photoType.photo_urls ?? []) === JSON.stringify(photoDraft) || Boolean(canPropose && photoType.active && pendingOf(photoType))}>
              {busy && <Loader2 className="spin" size={15}/>} Save photos
            </button>
          </>}>
          <StudioError message={dialogError}/>
          <div className="rst-grid rst-photos">
            {photoDraft.length ? <PhotoOrder photos={photoDraft} disabled={busy || uploading || Boolean(canPropose && photoType.active && pendingOf(photoType))} onChange={setPhotos}
              remove={index => setPhotos(photoDraft.filter((_, i) => i !== index))}/> :
              <div className="rst-empty"><Images/><strong>No photos yet</strong>Guests see sample images until you add photos.</div>}
            <div className="rst-stack">
              {canPropose && photoType.active && pendingOf(photoType)
                ? <p className="rst-note">An Owner or Admin must review the pending rate before you can save photos.</p>
                : <>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => void onPickFile(e.target.files?.[0])}/>
                  <button className="rst-upload" type="button" disabled={busy || uploading || photoDraft.length >= 24}
                    onDragOver={e => e.preventDefault()} onDrop={e => {
                      e.preventDefault();
                      if (busy || uploading) return;
                      if (e.dataTransfer.files.length > 1) { setDialogError("Drop one photo at a time."); return; }
                      void onPickFile(e.dataTransfer.files[0]);
                    }} onClick={() => fileRef.current?.click()}>
                    {uploading ? <Loader2 className="spin"/> : <Upload/>}
                    <strong>{uploading ? "Uploading…" : "Upload photo"}</strong>
                    <small>JPG, PNG or WebP · 5 MB max</small>
                  </button>
                  <button type="button" className="btn btn-soft" onClick={addUrl} disabled={busy || uploading || photoDraft.length >= 24}><Plus size={15}/> Add URL</button>
                </>}
              <p className="rst-note">{photoDraft.length} of 24 photos. Guests see the cover first.</p>
            </div>
          </div>
        </Modal>
      )}

      {draft && (
        <Modal isOpen onClose={closeEditor} title={editing ? `Edit ${editing.name}` : "Add room type"} className="studio-tools" size="xl"
          showCloseButton={!busy && !uploading} closeOnEscape={!busy && !uploading} closeOnOverlayClick={!busy && !uploading}
          unsaved={Boolean(createPhotos.length) || JSON.stringify(draft) !== JSON.stringify(editing ? draftFrom(editing) : emptyDraft())}
          footer={<>
            <button type="button" className="btn btn-soft" disabled={busy || uploading} onClick={() => setPreview({
              id: editing?.id ?? "", version: editing?.version ?? 0, name: draft.name.trim() || "New room type",
              active: draft.active, base_rate: Number(draft.baseRate), description: draft.description, beds: draft.beds,
              max_guests: Number(draft.maxGuests), size_sqm: Number(draft.sizeSqm) || null, badge_color_key: draft.badgeColorKey,
              photo_urls: editing ? editing.photo_urls : createPhotos,
              amenities: Array.from(new Set(draft.amenities.split(",").map(item => item.trim()).filter(Boolean))),
            })}><Eye size={16}/> Preview</button>
            <ModalCloseButton disabled={busy || uploading}>Cancel</ModalCloseButton>
            <button type="submit" className="btn btn-accent" form="studio-listing"
              disabled={busy || uploading || Boolean(editing && canPropose && draft.active && pendingOf(editing))}>
              {busy && <Loader2 className="spin" size={15}/>} {editing ? "Save changes" : "Create room type"}
            </button>
          </>}>
          <StudioError message={dialogError}/>
          <form id="studio-listing" className="rst-grid" onSubmit={event => { event.preventDefault(); void save(); }}>
            <div className="rst-stack">
              {editing ? (
                <div className="rst-flex rst-edit-photos">
                  {!!editing.photo_urls?.[0] && <Image src={editing.photo_urls[0]} unoptimized={roomPhotoNeedsDirectUrl(editing.photo_urls[0])} width={80} height={58} alt=""/>}
                  <button type="button" className="btn btn-soft" disabled={busy} onClick={async () => {
                    if (JSON.stringify(draft) !== JSON.stringify(draftFrom(editing)) && !(await dialogs.askConfirm({ title: "Discard edits?", message: "Opening the photo manager closes this editor. Unsaved changes are lost.", confirmText: "Discard edits" }))) return;
                    closeEditor();
                    openPhotos(editing);
                  }}><Images size={16}/> Manage photos ({editing.photo_urls?.length ?? 0})</button>
                </div>
              ) : <>
                <label className="rst-field" htmlFor="rt-name">Room type name
                  <input id="rt-name" className="form-input" type="text" value={draft.name} maxLength={120} onChange={e => set("name", e.target.value)} placeholder="Garden Twin Deluxe" {...formFieldProps(fields, "name", "catalog")} />
                  <FormFieldError errors={fields} field="name" prefix="catalog"/>
                  <small>You can’t rename a room type after creation.</small>
                </label>
                <div className="rst-field">
                  Room photos
                  <input ref={createFileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => void onPickCreateFiles(e.target.files)}/>
                  <button type="button" className="rst-upload" data-dragging={createDragOver} onClick={() => createFileRef.current?.click()}
                    disabled={busy || uploading || createPhotos.length >= 24} aria-label="Upload room photos"
                    onDragOver={e => { e.preventDefault(); setCreateDragOver(true); }}
                    onDragLeave={() => setCreateDragOver(false)}
                    onDrop={e => { e.preventDefault(); setCreateDragOver(false); if (!busy && !uploading) void onPickCreateFiles(e.dataTransfer.files); }}>
                    {uploading ? <Loader2 className="spin" size={18}/> : <ImagePlus size={18} aria-hidden="true"/>}
                    <strong>{uploading ? "Uploading…" : "Drag images here or choose photos"}</strong>
                    <small>JPG, PNG or WebP · 5 MB each · 1–24 photos</small>
                  </button>
                  {createPhotos.length > 0 && <PhotoOrder photos={createPhotos} disabled={busy || uploading} onChange={setCreatePhotos} remove={removeCreatePhoto}/>}
                  {photoError && <small className="form-error" role="alert">At least one room photo is required.</small>}
                </div>
              </>}
              <label className="rst-field" htmlFor="rt-desc">Guest description
                <textarea id="rt-desc" className="form-input" rows={3} required minLength={3} maxLength={1000} value={draft.description} onChange={e => set("description", e.target.value)}/>
              </label>
              <div className="rst-pair">
                <label className="rst-field" htmlFor="rt-guests">Max guests
                  <input id="rt-guests" className="form-input" type="number" required min={1} max={50} value={draft.maxGuests} onChange={e => set("maxGuests", e.target.value)}/>
                </label>
                <label className="rst-field" htmlFor="rt-size">Size (m², optional)
                  <input id="rt-size" className="form-input" type="number" min={1} max={2000} value={draft.sizeSqm} onChange={e => set("sizeSqm", e.target.value)}/>
                </label>
              </div>
              <label className="rst-field" htmlFor="rt-beds">Beds
                <input id="rt-beds" className="form-input" type="text" maxLength={120} required value={draft.beds} onChange={e => set("beds", e.target.value)} placeholder="1 king bed"/>
              </label>
              <label className="rst-field" htmlFor="rt-amenities">Amenities
                <textarea id="rt-amenities" className="form-input" rows={2} value={draft.amenities} onChange={e => setDraft({ ...draft, amenities: e.target.value, acknowledgeAmenities: false })} placeholder="Wi-Fi, work desk, balcony"/>
                <small>Separate items with commas.</small>
              </label>
              {editing && draft.amenities !== amenityList(editing.amenities) && (
                <label className="rst-check"><input type="checkbox" required checked={draft.acknowledgeAmenities} onChange={event => set("acknowledgeAmenities", event.target.checked)}/>
                  I reviewed the change for all assigned rooms and upcoming stays. Saved booking details stay unchanged.
                </label>
              )}
            </div>
            <div className="rst-stack">
              <label className="rst-field" htmlFor="rt-rate">{!editing && canPropose ? "Proposed rate" : "Base rate"} per night (₱)
                <input id="rt-rate" className="form-input" type="number" required min={0} max={10000000} step="0.01" value={draft.baseRate} onChange={e => set("baseRate", e.target.value)} readOnly={!!editing && canPropose}/>
              </label>
              {editing && pendingOf(editing) ? <p className="rst-note">
                {peso(pendingOf(editing)?.proposed_rate)} per night awaits approval.
                {canPropose && draft.active && " An Owner or Admin must decide before you can save changes to a published listing."}
              </p> : editing && canPropose && <button className="btn btn-soft" type="button" disabled={busy} onClick={async () => {
                if (JSON.stringify(draft) !== JSON.stringify(draftFrom(editing)) && !(await dialogs.askConfirm({ title: "Discard edits?", message: "Proposing a new rate closes this editor.", confirmText: "Discard edits" }))) return;
                closeEditor();
                await proposeRate(editing);
              }}>Propose new rate…</button>}
              <div className="rst-field">
                <label className="form-label">Badge color <span className="required">*</span></label>
                {editing && canPropose && editing.active ? (
                  <div className="rst-note">
                    <RoomTypeBadge name={colorName(draft.badgeColorKey)} colorKey={draft.badgeColorKey}/>
                    <small> Only an Owner or Admin can change this color.</small>
                  </div>
                ) : (
                  <>
                    <div className="rst-colors" role="radiogroup" aria-label="Badge color">
                      {ROOM_TYPE_COLORS.map(key => {
                        const owner = colorOwner(items, key, editing?.id);
                        return (
                          <label key={key} title={owner ? `Used by ${owner.name}` : `Use ${key}`}>
                            <input type="radio" name="studio-badge" disabled={Boolean(owner)} checked={draft.badgeColorKey === key}
                              onChange={() => set("badgeColorKey", key)}
                              aria-label={owner ? `${colorName(key)} — used by ${owner.name}` : colorName(key)}/>
                            <RoomTypeBadge name={colorName(key)} colorKey={key}/>
                            {owner && <small>{owner.name}</small>}
                          </label>
                        );
                      })}
                    </div>
                    <small aria-live="polite">Preview: <RoomTypeBadge name={editing?.name || draft.name.trim() || "Room type name"} colorKey={draft.badgeColorKey}/></small>
                  </>
                )}
              </div>
              {!editing && canPropose ? <p className="rst-note">Hidden until the Owner or Admin approves the rate.</p> : (
                <label className="rst-check">
                  <input type="checkbox" checked={draft.active} onChange={e => set("active", e.target.checked)} disabled={Boolean(editing && canPropose && !editing.active && pendingOf(editing))}/>
                  Published for future bookings
                </label>
              )}
              <label className="rst-field" htmlFor="rt-reason">Reason for change
                <textarea id="rt-reason" className="form-input" rows={3} maxLength={500} value={draft.reason} onChange={e => set("reason", e.target.value)} {...formFieldProps(fields, "reason", "catalog")}/>
                <FormFieldError errors={fields} field="reason" prefix="catalog"/>
              </label>
            </div>
          </form>
        </Modal>
      )}

      {preview && <GuestPreview preview={preview} unsaved={Boolean(draft)} close={() => setPreview(null)}/>}
    </div>
  );
}

function StudioError({ message }: { message: string }) {
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (message) alert.current?.scrollIntoView?.({ block: "nearest" }); }, [message]);
  return message ? <p className="rst-error" role="alert" ref={alert}>{message}</p> : null;
}

function GuestPreview({ preview, unsaved, close }: { preview: RoomType; unsaved: boolean; close: () => void }) {
  const [estimate, setEstimate] = useState(false);
  const pending = pendingOf(preview);
  const subtitle = unsaved ? "Unsaved guest preview" : preview.archived_at ? "Archived · hidden from guests"
    : preview.active ? "Guest preview" : pending ? "Unpublished · rate approval pending" : "Unpublished · hidden from guests";
  return (
    <Modal isOpen className="studio-tools" size="xl" title={preview.name} description={subtitle} onClose={close} confirmDiscard={false}
      footer={<>
        <ModalCloseButton>{unsaved ? "Back to editor" : "Close"}</ModalCloseButton>
        {!unsaved && !preview.archived_at && Number(preview.base_rate) > 0 &&
          <button type="button" className="btn btn-accent" onClick={() => setEstimate(!estimate)}>{estimate ? "Room details" : "Preview stay price"}</button>}
      </>}>
      <div className="rst-guest" data-estimate={estimate}>
        <RoomTypeDetailsBody room={previewRoom(preview)} note={null} rateLine={null}/>
        <div className="rst-price"><strong>{peso(preview.base_rate)}</strong> / night · base</div>
        {estimate && <StayEstimate room={preview}/>}
        {!unsaved && !estimate && <details className="rst-info">
          <summary>Staff details</summary>
          <ModalRows rows={[
            ["Rooms of this type", preview.physicalRooms ?? 0],
            ["In service", preview.activeRooms ?? 0],
            pending && ["Pending rate", peso(pending.proposed_rate)],
          ]}/>
        </details>}
      </div>
    </Modal>
  );
}

function StayEstimate({ room }: { room: RoomType }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [plans, setPlans] = useState<RatePlan[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic(`/api/catalog/room-types/${room.id}/rate-plans`, { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !Array.isArray(body.data)) { setError("Unable to verify nightly rates."); return; }
      setPlans(body.data);
    } catch {
      if (!signal?.aborted) setError("Unable to verify nightly rates.");
    }
  }, [room.id]);
  useInitialLoad(load);
  const today = dateValue(0);
  const nights = (Date.parse(end) - Date.parse(start)) / 86400000;
  const valid = start >= today && nights > 0 && nights <= 365;
  const rates = plans && valid ? nightlyRates(room.base_rate, plans, start, end) : [];
  return <div className="rst-stack rst-estimate">
    <div className="rst-pair">
      <label className="rst-field">Check-in<input type="date" className="form-input" value={start} min={today} onChange={event => { setStart(event.target.value); setEnd(""); }}/></label>
      <label className="rst-field">Check-out<input type="date" className="form-input" value={end} disabled={!start}
        min={start ? shiftDate(start, 1) : undefined} onChange={event => setEnd(event.target.value)}/></label>
    </div>
    {error ? <div className="rst-flex"><span role="alert">{error}</span><button className="btn btn-soft" type="button" onClick={() => { setError(""); void load(); }}>Retry</button></div>
      : !plans ? <span role="status">Checking nightly rates…</span>
      : start && end && !valid ? <span role="alert">Choose 1–365 nights, starting today or later.</span>
      : rates.length > 0 && <details className="rst-breakdown">
        <summary>{nights} night{nights === 1 ? "" : "s"} · {peso(stayTotal(rates))}</summary>
        {rates.map(night => <div key={night.date}><span>{night.date}</span><b>{peso(night.rate)}</b></div>)}
      </details>}
    <small>Estimated room charge before discounts and extras. Availability and stay rules are not checked.</small>
  </div>;
}

function PhotoOrder({ photos, onChange, remove, disabled }: {
  photos: string[]; onChange: (photos: string[]) => void; remove: (index: number) => void; disabled: boolean;
}) {
  const [message, setMessage] = useState("");
  const [position, select] = useState(0);
  const current = Math.min(position, photos.length - 1);
  function movePhoto(from: number, to: number) {
    const next = [...photos];
    const [selected] = next.splice(from, 1);
    next.splice(to, 0, selected);
    onChange(next);
    select(to);
    setMessage(to === 0 ? "Photo " + (from + 1) + " is now the cover." : "Photo moved to position " + (to + 1) + ".");
  }
  return <div className="rst-photo-order">
    <div className="rst-stage">
      <Image src={photos[current]} width={720} height={540} unoptimized={roomPhotoNeedsDirectUrl(photos[current])} alt=""/>
      <span>{current === 0 && "Cover · "}{current + 1} / {photos.length}</span>
    </div>
    <div className="rst-flex">
      <button className="btn btn-soft" type="button" disabled={disabled || current === 0} onClick={() => movePhoto(current, current - 1)} aria-label="Move earlier" title="Move earlier"><ChevronLeft size={18}/></button>
      <button className="btn btn-soft" type="button" disabled={disabled || current === photos.length - 1} onClick={() => movePhoto(current, current + 1)} aria-label="Move later" title="Move later"><ChevronRight size={18}/></button>
      <button className="btn btn-soft danger-action" type="button" disabled={disabled}
        onClick={() => { remove(current); select(Math.max(0, current - 1)); setMessage("Removed photo " + (current + 1) + "."); }}
        aria-label="Remove photo" title="Remove photo"><Trash2 size={16}/></button>
    </div>
    <div className="rst-filmstrip">
      {photos.map((url, index) => (
        <div className="rst-thumb" role="group" aria-label={"Photo " + (index + 1)} key={index + url}>
          <button type="button" aria-pressed={index === current} onClick={() => select(index)}>
            <Image src={url} width={160} height={100} unoptimized={roomPhotoNeedsDirectUrl(url)} alt={"Room photo " + (index + 1)}/>
          </button>
          {index === 0 ? <span><Star size={14}/>Cover</span> :
            <button type="button" disabled={disabled} onClick={() => movePhoto(index, 0)} aria-label="Set as cover">Set cover</button>}
        </div>
      ))}
    </div>
    <small role="status">{message}</small>
  </div>;
}
