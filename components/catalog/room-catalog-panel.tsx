"use client";

import Image from "next/image";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";

import { useInitialLoad } from "@/hooks/use-initial-load";
import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useMemo, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ChevronLeft, ChevronRight, Star, BedDouble, Building2, CalendarRange, Check, Eye, ImagePlus, Images, Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Upload, Users, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import "@/components/manager/staff-inbox.css";
import "@/components/admin/spaces.css";
import { HavenDataToolbar, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { RoomTypeDetailsBody } from "@/components/booking/room-details";
import { roomPrimary } from "@/lib/room-images";
import { canProposeRoomTypeRate, canSetRoomTypeRate } from "@/lib/permissions";
import { daysLabel, type RatePlan } from "@/lib/rate-plans";
import { canApprovePredictiveRates } from "@/lib/analytics/access";
import { ROOM_TYPE_COLORS } from "@/lib/room-type-badge";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { ModalRows, SideSlip, SideTicket } from "@/components/ui/modal-parts";
import type { Role } from "@/lib/types";
import type { AvailableRoomType } from "@/lib/booking";
import RoomRosterPanel from "@/components/manager/room-roster-panel";
import { BreakfastOffers } from "@/components/catalog/breakfast-offers";
import "@/components/catalog/haven-services.css";

type Proposal = { id: string; proposed_rate: number; reason: string; status: string; created_at: string };
type PlanDraft = { name: string; startDate: string; endDate: string; days: string[]; nightlyRate: string; reason: string };
const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const dateValue = (days: number) => {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
};
const emptyPlanDraft = (): PlanDraft => ({ name: "", startDate: dateValue(1), endDate: dateValue(7), days: [...DAY_OPTIONS], nightlyRate: "", reason: "" });
type RoomType = {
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

const peso = (value: unknown) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(Number(value || 0));
const label = (value: unknown) => String(value ?? "").replaceAll("_", " ");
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
    all: items,
    published: items.filter(item => item.active && !item.archived_at),
    unpublished: items.filter(item => !item.active && !item.archived_at),
    pending: items.filter(item => pendingOf(item)),
    archived: items.filter(item => item.archived_at),
  }), [items]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groups[view as keyof typeof groups].filter(item =>
      [item.name, item.description, item.beds, item.max_guests, item.base_rate, item.size_sqm, item.amenities]
        .join(" ").replaceAll("_", " ").toLowerCase().includes(term));
  }, [groups, search, view]);
  const openEditor = (item: RoomType) => { setDialogError(""); setFields({});  setEditing(item); setDraft(draftFrom(item)); };
  const openCreate = () => { setDialogError(""); setFields({});  setEditing(null); setDraft(emptyDraft()); setCreatePhotos([]); setPhotoError(false); keepCreatePhotos.current = false; };
  // Closing the create modal: if the type was never created, its uploaded photos
  // are orphans in storage — remove them best-effort. After a successful create
  // keepCreatePhotos suppresses the cleanup so attached photos survive.
  const closeEditor = () => {
    if (!editing && draft && !keepCreatePhotos.current) for (const url of createPhotos) void deletePhoto(url);
    if (!editing) { setCreatePhotos([]); setPhotoError(false); keepCreatePhotos.current = false; }
    setEditing(null); setDraft(null);
  };
  const openPhotos = (item: RoomType) => { setDialogError(""); setFields({});  setPhotoType(item); setPhotoDraft(Array.isArray(item.photo_urls) ? [...item.photo_urls] : []); };
  const closePhotos = () => { setPhotoType(null); setPhotoDraft(null); };

  // Rate plans: dated overlays on base rate — weekend/seasonal/holiday pricing.
  // Manager proposes, Owner/Admin approve, anyone here can retire. Plans price
  // FUTURE bookings only; confirmed bookings keep their agreed rates.
  const openPlans = async (item: RoomType) => { setDialogError(""); setFields({});
    setPlanType(item); setPlans(null); setPlanDraft(null);
    const response = await fetchPublic(`/api/catalog/room-types/${item.id}/rate-plans`, { cache: "no-store" });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to load rate plans.", body.outcome === "unknown" ? "warning" : "error"); setPlans([]); return; }
    setPlans(body.data ?? []);
  };
  const loadPlans = async (id: string) => {
    const response = await fetchPublic(`/api/catalog/room-types/${id}/rate-plans`, { cache: "no-store" });
    const body = await readResponse(response);
    if (response.ok) setPlans(body.data ?? []);
  };
  const proposePlan = async () => {
    if (!planType || !planDraft) return;
    setFields({});
    if (planDraft.name.trim().length < 3) { fieldError("planName", "Please enter a plan name with at least 3 characters.", "rp-name"); return; }
    if (!planDraft.days.length) { notify("Choose at least one day of the week.", "warning"); return; }
    if (!Number.isFinite(Number(planDraft.nightlyRate)) || Number(planDraft.nightlyRate) < 0) { fieldError("planRate", "Please enter a valid nightly rate.", "rp-rate"); return; }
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
    const response = await fetchPublic(`/api/catalog/rate-plans/${plan.id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, reason: reason.trim() }),
    });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to review the rate plan.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(decision === "approve" ? `${plan.name} is live — it prices future bookings from ${plan.start_date}.` : `${plan.name} rejected.`);
    await loadPlans(planType.id);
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
    const response = await fetchPublic(`/api/catalog/rate-plans/${plan.id}/retire`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to retire the rate plan.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(`${plan.name} retired.`);
    await loadPlans(planType.id);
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
    if (!file || photoDraft == null) return;
    if (photoDraft.length >= 24) { notify("A room type can hold up to 24 photos.", "warning"); return; }
    const url = await uploadPhoto(file);
    if (url) setPhotos([...photoDraft, url]);
    if (fileRef.current) fileRef.current.value = "";
  };

  // Create-modal uploads go straight to storage (upload-first, delete-on-abandon):
  // the previews are the persisted public URLs the RPC stores with the new type.
  const onPickCreateFiles = async (files: FileList | null | undefined) => {
    if (!files?.length) return;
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
    if (!photoType || photoDraft == null) return;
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
    if (!draft) return;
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
    const response = await fetchPublic(`/api/catalog/room-types/${item.id}/rate-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rate: amount, reason: reason.trim(), version: item.version }),
    });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to submit the rate proposal.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(`Rate proposal for ${item.name} sent for approval.`);
    await load();
  };

  const archiveType = async (item: RoomType) => {
    const reason = await dialogs.askPrompt({ title: `Archive ${item.name}?`, message: "Guests can no longer book it. Its history stays. Move its rooms and its coming bookings first.", aside: value => <><h3>The room type after this</h3><SideTicket to={item.name} level="Archived" tone="bad" text={value} empty="Your reason shows here" /></>, label: "Reason", submitText: "Archive room type", variant: "danger", required: true, multiline: true, rows: 3, validation: reasonCheck });
    if (!reason?.trim()) return;
    try {
      const response = await fetchPublic(`/api/catalog/room-types/${item.id}/archive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: item.version, reason: reason.trim() }) });
      const result = await readResponse(response);
      notify(response.ok ? `${item.name} archived. History has been retained.` : result.error ?? "Unable to archive this type.", response.ok ? "success" : "error");
      if (response.ok) await load();
    } catch { notify("Unable to reach the room catalog. Try again.", "warning"); }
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
  };

  return (
    <div className="workspace-body-inner si-workspace hs hs-gallery">
      <header className="si-title">
        <div><small>Haven Spaces · Guest catalog</small><h1>Room types &amp; photos</h1></div>
        <div className="si-actions">
          <div className="hs-tabs" role="group" aria-label="View">{(["Rooms", "Breakfast"] as const).map(name => <button key={name} type="button" aria-pressed={(name === "Breakfast") === breakfast} onClick={() => setBreakfast(name === "Breakfast")}>{name}</button>)}</div>
          <button className="si-button" onClick={() => void load()} disabled={loading} title="Refresh catalog">
            <RefreshCw size={16}/> Refresh
          </button>
          {!breakfast && <button className="si-button primary" onClick={openCreate} disabled={loading || !!error}>
            <Plus size={16}/> Add room type
          </button>}
        </div>
      </header>
      {!breakfast && !error && !loading && <ModuleSummaryCards layout="workload" ariaLabel="Catalog filters" activeQueue={view} onSelect={setView} cards={[
        { queue:"all", label:"All types", value:items.length, hint:"Including archived", icon:BedDouble, tone:"active" },
        { queue:"published", label:"Published", value:groups.published.length, hint:"Guest catalog", icon:Eye, tone:"done" },
        { queue:"unpublished", label:"Unpublished", value:groups.unpublished.length, hint:"Hidden from guests", icon:Pencil, tone:"today" },
        { queue:"pending", label:"Rate review", value:groups.pending.length, hint:"Pending approval", icon:CalendarRange, tone:groups.pending.length ? "attention" : "active" },
        { queue:"archived", label:"Archived", value:groups.archived.length, hint:"Retained for history", icon:Building2 },
      ]}/>}
      {!breakfast && <HavenDataToolbar
        search={<HavenSearchInput value={search} onValueChange={setSearch} label="Search room types" placeholder="Search room types..." />}
        resultCount={visible.length}
        resultNoun="room types"
        hasActiveFilters={search.trim() !== "" || view !== "all"}
        onClearFilters={() => { setSearch(""); setView("all"); }}
        label="Search room types"
      />}
      {loading ? (
        <div className="empty"><Loader2 className="spin"/><h3>Loading room catalog…</h3></div>
      ) : error ? (
        <div className="empty"><Building2/><h3>Catalog unavailable</h3><p>{error}</p></div>
      ) : breakfast ? <BreakfastOffers role={role} rooms={items.filter(item => !item.archived_at)} /> : (
        <div>
          <div className="catalog-cards">
            {visible.map((item) => {
              const primary = roomPrimary(item.photo_urls, item.name);
              const pending = pendingOf(item);
              return (
                <article className="catalog-card" key={item.id}>
                  <div className="catalog-card-media">
                    {primary ? <Image src={primary} alt="" width={480} height={270} unoptimized={roomPhotoNeedsDirectUrl(primary)} /> : <span className="catalog-card-empty"><ImagePlus size={22}/></span>}
                    <span className="hs-photo-count"><Images size={15}/> {item.photo_urls?.length ? item.photo_urls.length + (item.photo_urls.length === 1 ? " photo" : " photos") : "Sample image"}</span>
                    <span className="hs-publication">{item.archived_at ? "Archived" : item.active ? "Published" : "Unpublished"}</span>
                  </div>
                  <div className="catalog-card-body">
                    <h3>{item.name} {item.badge_color_key && <RoomTypeBadge name={colorName(item.badge_color_key)} colorKey={item.badge_color_key}/>}</h3>
                    <p className="catalog-card-desc">{label(item.description.length > 120 ? item.description.slice(0, 120) + "…" : item.description)}</p>
                    <ul className="catalog-card-facts">
                      <li><Users size={13} aria-hidden="true"/> {item.max_guests} {item.max_guests === 1 ? "guest" : "guests"}</li>
                      <li><BedDouble size={13} aria-hidden="true"/> {label(item.beds)}</li>
                      {item.size_sqm ? <li>{item.size_sqm} m²</li> : null}
                      <li><Building2 size={13} aria-hidden="true"/> {item.physicalRooms ?? 0} room{(item.physicalRooms ?? 0) !== 1 ? "s" : ""} · {item.activeRooms ?? 0} active</li>
                    </ul>
                    <div className="catalog-card-rate">
                      <strong>{peso(item.base_rate)}</strong>
                      <small>/ night{pending ? "" : " · base rate"}</small>
                      {pending && <small className="muted">Proposed · {peso(pending.proposed_rate)}</small>}
                    </div>
                    {!item.active && <p className="catalog-card-why">{item.archived_at ? `Archived — ${item.archive_reason || "retained for history"}` : publishHint(item)}</p>}
                    <div className="btn-row catalog-card-actions">
                      {pending && canSetRate && (
                        <>
                          <button className="table-action view-action" onClick={() => void reviewProposal(item, pending, "approve")} title={`Approve ${peso(pending.proposed_rate)} per night`}><Check size={14}/> Approve rate</button>
                          <button className="table-action danger-action" onClick={() => void reviewProposal(item, pending, "reject")} title="Reject this rate proposal"><X size={14}/> Reject</button>
                        </>
                      )}
                      <button className="table-action view-action" onClick={() => setPreview(item)} title="See this type as guests see it"><Eye size={14}/> Preview</button>
                      {!item.archived_at && <>
                        <button className="table-action view-action" onClick={() => setRosterType(item.name)}><Building2 size={14}/> Rooms ({item.physicalRooms ?? 0})</button>
                        <button className="table-action view-action" onClick={() => void openPlans(item)} title="Weekend, seasonal, and holiday rate overlays"><CalendarRange size={14}/> Rate plans</button>
                        <button className="table-action view-action" onClick={() => openPhotos(item)} aria-label={"Manage photos for " + item.name}><Images size={14}/> Manage photos</button>
                        <button className="table-action view-action" onClick={() => openEditor(item)}><Pencil size={14}/> Edit</button>
                        {canArchive && <button className="table-action danger-action" onClick={() => void archiveType(item)}><Trash2 size={14}/> Archive type</button>}
                      </>}
                    </div>
                    <p className="catalog-card-version muted">v{item.version} · changes are audited</p>
                  </div>
                </article>
              );
            })}
          </div>
          {visible.length === 0 && <div className="empty"><Search/><h3>No room types match</h3><p>Try a different search, or add a room type.</p></div>}
        </div>
      )}
      <ToastStack controller={feedback} />
      {dialogs.view}
      {rosterType !== null && <RoomRosterPanel initialType={rosterType} onClose={() => { setRosterType(null); void load(); }} />}

      {preview && (
        <Modal isOpen onClose={() => setPreview(null)} title={preview.name}
          description={`Rooms & suites · up to ${preview.max_guests} guest${preview.max_guests !== 1 ? "s" : ""}`}
          size="full" className="room-details-modal"
          aside={<>
            <h3>Nightly base rate</h3>
            <p className="modal-aside-value">{peso(preview.base_rate)}</p>
            <p data-tone={preview.active ? "ok" : "warn"}>{preview.active ? "Guests can see this room type" : "Draft, not visible to guests"}</p>
            <ModalRows rows={[
              ["Rooms of this type", preview.physicalRooms ?? 0],
              ["In service", preview.activeRooms ?? 0],
              pendingOf(preview) && ["New rate", "Waiting for approval"],
            ]} />
          </>}>{dialogError && <p className="booking-error" role="alert">{dialogError}</p>}
          {!preview.active && <strong className="rd-draft-banner">DRAFT — not visible to guests{pendingOf(preview) ? " (rate approval pending)" : ""}</strong>}
          <RoomTypeDetailsBody
            room={previewRoom(preview)}
            note={null}
            rateLine={null}
          />
        </Modal>
      )}

      {planType && (
        <Modal isOpen onClose={() => { setPlanType(null); setPlans(null); setPlanDraft(null); }} title={`Rate plans — ${planType.name}`}
          description={`Dated overlays on the ${peso(planType.base_rate)} base rate: weekends, seasons, holidays. A live plan prices future bookings only — confirmed bookings keep their agreed rates. When plans overlap, the narrowest date range wins.`}
          aside={planDraft && <>
            <h3>What the approver sees</h3>
            <SideSlip title={planDraft.name.trim() || "New rate plan"} sub={`${planDraft.startDate} to ${planDraft.endDate}`} lines={[
              { label: "Base rate", value: peso(planType.base_rate) },
              { label: "Plan rate", note: planDraft.days.length === 7 ? "Every night" : planDraft.days.join(", ") || "Choose the days", value: planDraft.nightlyRate ? peso(planDraft.nightlyRate) : "Not set", hot: true },
            ]} />
            <p>Bookings already confirmed keep their price.</p>
          </>}
          size="lg" footer={plans && <div className="form-actions">{planDraft ? <><button type="button" className="btn btn-soft" onClick={() => setPlanDraft(null)}>Cancel</button><button type="button" className="btn btn-accent" onClick={proposePlan} disabled={busy}>{busy ? <Loader2 className="spin" size={15}/> : null} Send for approval</button></> : canPropose ? <button type="button" className="btn btn-soft" onClick={() => setPlanDraft(emptyPlanDraft())}><Plus size={15}/> Propose rate plan</button> : <button type="button" className="btn btn-soft" onClick={() => { setPlanType(null); setPlans(null); }}>Close</button>}</div>}>{dialogError && <p className="booking-error" role="alert">{dialogError}</p>}
          {plans == null ? (
            <div className="empty"><Loader2 className="spin"/><h3>Loading rate plans…</h3></div>
          ) : (
            <div className="rate-plan-manager">
              {plans.length === 0 && !planDraft && (
                <div className="empty"><CalendarRange/><h3>No rate plans yet</h3><p>Every night currently prices at the {peso(planType.base_rate)} base rate.</p></div>
              )}
              {plans.map((plan) => (
                <div className="rate-plan-row" key={plan.id}>
                  <div className="rate-plan-main">
                    <strong>{plan.name}</strong>
                    {plan.created_from_analytics && <span className="badge pending">Predictive recommendation</span>}
                    <StatusBadge status={plan.status === "active" ? "active" : plan.status === "pending" ? "pending" : "inactive"} label={label(plan.status)} />
                    <p className="muted">{plan.start_date} → {plan.end_date} · {daysLabel(plan.days_of_week)} · <strong>{peso(plan.nightly_rate)}</strong>/night{plan.reason ? ` · “${plan.reason}”` : ""}{plan.decision_reason ? ` · ${label(plan.status)}: “${plan.decision_reason}”` : ""}</p>
                  </div>
                  <div className="btn-row">
                    {plan.status === "pending" && canSetRate && (!plan.created_from_analytics || canApprovePredictiveRates(role)) && (
                      <>
                        <button className="table-action view-action" onClick={() => void reviewPlan(plan, "approve")}><Check size={14}/> Approve</button>
                        <button className="table-action danger-action" onClick={() => void reviewPlan(plan, "reject")}><X size={14}/> Reject</button>
                      </>
                    )}
                    {plan.status === "active" && (
                      <button className="table-action danger-action" onClick={() => void retirePlan(plan)} title="Stop pricing future nights">Retire</button>
                    )}
                  </div>
                </div>
              ))}
              {planDraft ? (
                <div className="form-dialog rate-plan-form">
                  <div className="form-field">
                    <div className="form-field-wrapper">
                      <label htmlFor="rp-name" className="form-label">Plan name <span className="required">*</span></label>
                      <input id="rp-name" className="form-input" type="text" value={planDraft.name} onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })} placeholder="Holy Week peak" {...formFieldProps(fields, "planName", "catalog")} /><FormFieldError errors={fields} field="planName" prefix="catalog" />
                      <small className="muted">Shown to approvers and in the audit trail, never to guests.</small>
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-field-wrapper">
                      <label htmlFor="rp-start" className="form-label">Start date <span className="required">*</span></label>
                      <input id="rp-start" className="form-input" type="date" min={dateValue(0)} value={planDraft.startDate} onChange={(e) => setPlanDraft({ ...planDraft, startDate: e.target.value })}/>
                    </div>
                    <div className="form-field-wrapper">
                      <label htmlFor="rp-end" className="form-label">End date <span className="required">*</span></label>
                      <input id="rp-end" className="form-input" type="date" min={planDraft.startDate} value={planDraft.endDate} onChange={(e) => setPlanDraft({ ...planDraft, endDate: e.target.value })}/>
                    </div>
                    <div className="form-field-wrapper">
                      <label htmlFor="rp-rate" className="form-label">Rate / night (₱) <span className="required">*</span></label>
                      <input id="rp-rate" className="form-input" type="number" min={0} value={planDraft.nightlyRate} onChange={(e) => setPlanDraft({ ...planDraft, nightlyRate: e.target.value })} placeholder={String(planType.base_rate)} {...formFieldProps(fields, "planRate", "catalog")} /><FormFieldError errors={fields} field="planRate" prefix="catalog" />
                    </div>
                  </div>
                  <div className="form-field">
                    <div className="form-field-wrapper">
                      <label className="form-label">Days of week <span className="required">*</span></label>
                      <div className="rt-color-row" role="group" aria-label="Days of week">
                        {DAY_OPTIONS.map((day) => (
                          <label key={day} className="checkbox-option">
                            <input type="checkbox" checked={planDraft.days.includes(day)}
                              onChange={(e) => setPlanDraft({ ...planDraft, days: e.target.checked ? [...planDraft.days, day] : planDraft.days.filter((d) => d !== day) })}/>
                            <span>{day}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="form-field">
                    <div className="form-field-wrapper">
                      <label htmlFor="rp-reason" className="form-label">Reason <span className="required">*</span></label>
                      <input id="rp-reason" className="form-input" type="text" value={planDraft.reason} onChange={(e) => setPlanDraft({ ...planDraft, reason: e.target.value })} placeholder="Audited with the proposal" {...formFieldProps(fields, "planReason", "catalog")} /><FormFieldError errors={fields} field="planReason" prefix="catalog" />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </Modal>
      )}

      {photoType && photoDraft != null && (
        <Modal isOpen onClose={closePhotos} title={`Manage photos — ${photoType.name}`}
          description="The first photo is the cover guests see. Reorder, set a new cover, add by URL or upload."
          size="lg" footer={<div className="form-actions"><button type="button" className="btn btn-soft" onClick={closePhotos}>Cancel</button><button type="button" className="btn btn-accent" onClick={savePhotos} disabled={busy}>{busy ? <Loader2 className="spin" size={15}/> : null} Save photos</button></div>}>{dialogError && <p className="booking-error" role="alert">{dialogError}</p>}
          <div className="form-dialog">
            <div className="form-field">
              <div className="form-field-wrapper">
                <label className="form-label">Photo gallery <span className="muted">({photoDraft.length}/24)</span></label>
                {photoDraft.length ? <PhotoOrder photos={photoDraft} disabled={busy || uploading} onChange={setPhotos}
                  remove={index => setPhotos(photoDraft.filter((_, i) => i !== index))}/> :
                  <p className="muted">No photos yet. Guests see sample images until you add room photos.</p>}
                <div className="photo-tools">
                  <button type="button" className="btn btn-soft" onClick={addUrl}><Plus size={15}/> Add URL</button>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => onPickFile(e.target.files?.[0])} />
                  <button type="button" className="btn btn-soft" disabled={uploading} onClick={() => fileRef.current?.click()}>
                    {uploading ? <Loader2 className="spin" size={15}/> : <Upload size={15}/>} {uploading ? "Uploading…" : "Upload photo"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {draft && (
        <Modal isOpen onClose={closeEditor} title={editing ? `Edit ${editing.name}` : "Add room type"}
          description={editing
            ? "Changes are audited and apply to future bookings only. Room type name is fixed."
            : canPropose
              ? "New room types start inactive. As Manager, your rate goes to Owner/Admin for approval before the type can go live."
              : "Create a guest-facing room type. It appears on Find a Room once active."}
          aside={<>
            <h3>What guests see</h3>
            <p className="modal-aside-value modal-aside-name">{draft.name.trim() || "New room type"}</p>
            <ModalRows rows={[["A night", draft.baseRate ? peso(draft.baseRate) : "Not set"], ["Guests", `Up to ${draft.maxGuests || "?"}`], draft.beds.trim() && ["Beds", draft.beds.trim()], draft.sizeSqm && ["Size", `${draft.sizeSqm} sqm`]]} />
            <p>{draft.active ? "Guests can book this type." : "Hidden from guests until it is published."}</p>
          </>}
          size="lg" footer={<div className="form-actions">{editing && canPropose && <button type="button" className="btn btn-soft" onClick={() => void proposeRate(editing)}>Propose new rate…</button>}<button type="button" className="btn btn-soft" onClick={closeEditor}>Cancel</button><button type="button" className="btn btn-accent" onClick={save} disabled={busy || (!editing && uploading)}>{busy ? <Loader2 className="spin" size={15}/> : null} {editing ? "Save changes" : "Create room type"}</button></div>}>{dialogError && <p className="booking-error" role="alert">{dialogError}</p>}
          <div className="form-dialog">
            {!editing && (
              <div className="form-field">
                <div className="form-field-wrapper">
                  <label htmlFor="rt-name" className="form-label">Room type name <span className="required">*</span></label>
                  <input id="rt-name" className="form-input" type="text" value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="Garden Twin Deluxe" {...formFieldProps(fields, "name", "catalog")} /><FormFieldError errors={fields} field="name" prefix="catalog" />
                  <small className="muted">Names are permanent — physical rooms and past reservations reference them.</small>
                </div>
              </div>
            )}
            {editing && (
              <div className="form-field">
                <div className="form-field-wrapper">
                  <label className="form-label">Photos <span className="muted">({(editing.photo_urls ?? []).length}/24)</span></label>
                  <button type="button" className="btn btn-soft" onClick={async () => {
                    // Photo edits save independently, so the editor must close first —
                    // confirm when there are unsaved changes to lose.
                    if (JSON.stringify(draft) !== JSON.stringify(draftFrom(editing)) && !(await dialogs.askConfirm({ title: "Discard edits?", message: "Opening the photo manager closes this editor. Unsaved changes are lost.", confirmText: "Discard edits" }))) return;
                    closeEditor();
                    openPhotos(editing);
                  }}><Images size={15}/> Open photo manager</button>
                </div>
              </div>
            )}
            <div className="form-field">
              <div className="form-field-wrapper">
                <label htmlFor="rt-desc" className="form-label">Description <span className="required">*</span></label>
                <textarea id="rt-desc" className="form-input" rows={3} value={draft.description} onChange={(e) => set("description", e.target.value)} placeholder="What makes this room worth booking?"/>
              </div>
            </div>
            {!editing && (
              <div className="form-field">
                <div className="form-field-wrapper">
                  <label className="form-label">Room photos <span className="required">*</span></label>
                  <small className="muted">Upload at least one guest-facing room photo. You can add, reorder, or change photos later.</small>
                  <input ref={createFileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => onPickCreateFiles(e.target.files)}/>
                  <button type="button" className={`photo-drop${createDragOver ? " dragover" : ""}`} onClick={() => createFileRef.current?.click()} disabled={uploading}
                    aria-label="Upload room photos"
                    onDragOver={(e) => { e.preventDefault(); setCreateDragOver(true); }}
                    onDragLeave={() => setCreateDragOver(false)}
                    onDrop={(e) => { e.preventDefault(); setCreateDragOver(false); void onPickCreateFiles(e.dataTransfer.files); }}>
                    {uploading ? <Loader2 className="spin" size={18}/> : <ImagePlus size={18} aria-hidden="true"/>}
                    <span>{uploading ? "Uploading…" : "Drag images here or choose photos"}</span>
                    <small>JPG, PNG, or WebP · up to 5 MB each</small>
                  </button>
                  {createPhotos.length > 0 && (
                    <PhotoOrder photos={createPhotos} disabled={busy || uploading} onChange={setCreatePhotos} remove={removeCreatePhoto}/>
                  )}
                  {photoError && <small className="form-error" role="alert">At least one room photo is required.</small>}
                </div>
              </div>
            )}
            <div className="form-row">
              <div className="form-field-wrapper">
                <label htmlFor="rt-guests" className="form-label">Max guests <span className="required">*</span></label>
                <input id="rt-guests" className="form-input" type="number" min={1} max={50} value={draft.maxGuests} onChange={(e) => set("maxGuests", e.target.value)}/>
              </div>
              <div className="form-field-wrapper">
                <label htmlFor="rt-beds" className="form-label">Beds <span className="required">*</span></label>
                <input id="rt-beds" className="form-input" type="text" value={draft.beds} onChange={(e) => set("beds", e.target.value)} placeholder="1 King"/>
              </div>
              <div className="form-field-wrapper">
                <label htmlFor="rt-size" className="form-label">Size (m²)</label>
                <input id="rt-size" className="form-input" type="number" min={1} value={draft.sizeSqm} onChange={(e) => set("sizeSqm", e.target.value)} placeholder="—"/>
              </div>
              <div className="form-field-wrapper">
                <label htmlFor="rt-rate" className="form-label">Base rate / night {canSetRate && <span className="required">*</span>}</label>
                <input id="rt-rate" className="form-input" type="number" min={0} value={draft.baseRate} onChange={(e) => set("baseRate", e.target.value)} readOnly={!!editing && canPropose}/>
                {editing && canPropose && <small className="muted">Read-only for Manager — use “Propose new rate” below; Owner/Admin approve changes.</small>}
                {!editing && canPropose && <small className="muted">Goes to Owner/Admin for approval; the type starts inactive.</small>}
              </div>
            </div>
            <div className="form-field">
              <div className="form-field-wrapper">
                <label htmlFor="rt-amenities" className="form-label">Amenities</label>
                <input id="rt-amenities" className="form-input" type="text" value={draft.amenities} onChange={(e) => set("amenities", e.target.value)} placeholder="Wi-Fi, Breakfast, Pool — comma separated"/>
              </div>
            </div>
            <div className="form-field">
              <div className="form-field-wrapper">
                <label className="form-label">Badge color <span className="required">*</span></label>
                <small className="muted">Identifies this room type on room cards everywhere — independent of room status. Each live type has its own color.</small>
                {editing && canPropose && editing.active ? (
                  <>
                    <div className="rt-color-row"><RoomTypeBadge name={editing.name} colorKey={draft.badgeColorKey}/></div>
                    <small className="muted">Read-only for Manager — only Owner/Admin can change the badge color of an active room type.</small>
                  </>
                ) : (
                  <>
                    <div className="rt-color-row" role="radiogroup" aria-label="Badge color">
                      {ROOM_TYPE_COLORS.map((key) => {
                        const owner = colorOwner(items, key, editing?.id);
                        return (
                          <button type="button" key={key} className="rt-color-swatch" role="radio" aria-checked={draft.badgeColorKey === key}
                            disabled={Boolean(owner)} onClick={() => set("badgeColorKey", key)}
                            title={owner ? `Used by ${owner.name}` : `Use ${key}`}
                            aria-label={owner ? `${colorName(key)} — used by ${owner.name}` : colorName(key)}>
                            <RoomTypeBadge name={colorName(key)} colorKey={key}/>
                            {owner && <small>{owner.name}</small>}
                          </button>
                        );
                      })}
                    </div>
                    <small className="muted" aria-live="polite">Preview: <RoomTypeBadge name={editing?.name || draft.name.trim() || "Room type name"} colorKey={draft.badgeColorKey}/></small>
                  </>
                )}
              </div>
            </div>
            <div className="form-field">
              <label className="checkbox-option">
                <input type="checkbox" checked={draft.active} onChange={(e) => set("active", e.target.checked)} disabled={!editing && canPropose}/>
                <span>Active for future booking{!editing && canPropose ? " — enabled after the rate is approved" : ""}</span>
              </label>
            </div>
            <div className="form-field">
              <div className="form-field-wrapper">
                {editing && draft.amenities !== amenityList(editing.amenities) && <label className="checkbox-option"><input type="checkbox" checked={draft.acknowledgeAmenities} onChange={event => set("acknowledgeAmenities", event.target.checked)} /><span>I reviewed this standard-amenity change for all assigned rooms and upcoming stays. Existing booking snapshots remain unchanged.</span></label>}
                <label htmlFor="rt-reason" className="form-label">Reason for change <span className="required">*</span></label>
                <input id="rt-reason" className="form-input" type="text" value={draft.reason} onChange={(e) => set("reason", e.target.value)} placeholder="Audited with every save" {...formFieldProps(fields, "reason", "catalog")} /><FormFieldError errors={fields} field="reason" prefix="catalog" />
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function PhotoOrder({ photos, onChange, remove, disabled }: {
  photos: string[]; onChange: (photos: string[]) => void; remove: (index: number) => void; disabled: boolean;
}) {
  const [message,setMessage] = useState("");
  function movePhoto(from: number, to: number) {
    const next = [...photos];
    const [selected] = next.splice(from, 1);
    next.splice(to, 0, selected);
    onChange(next);
    setMessage(to === 0 ? "Photo " + (from + 1) + " is now the cover." : "Photo moved to position " + (to + 1) + ".");
  }
  return <div className="hs-photos">
    <div className="hs-photo-grid">
      {photos.map((url,index) => (
        <div className="photo-tile" role="group" aria-label={"Photo " + (index + 1)} key={url}>
          <Image src={url} width={360} height={240} unoptimized={roomPhotoNeedsDirectUrl(url)} alt={"Room photo " + (index + 1)}/>
          <div className="hs-photo-tools">
            <div>
              {index === 0 ? <span className="photo-cover-tag"><Star size={15}/>Cover</span> :
                <button type="button" disabled={disabled} onClick={() => movePhoto(index, 0)} aria-label="Set as cover"><Star size={15}/>Set cover</button>}
              <button type="button" disabled={disabled} onClick={() => { remove(index); setMessage("Removed photo " + (index + 1) + "."); }} aria-label="Remove photo" title="Remove photo"><Trash2 size={16}/></button>
            </div>
            <div>
              <button type="button" disabled={disabled || index === 0} onClick={() => movePhoto(index, index - 1)} aria-label="Move earlier"><ChevronLeft size={17}/></button>
              <span>{index + 1} of {photos.length}</span>
              <button type="button" disabled={disabled || index === photos.length - 1} onClick={() => movePhoto(index, index + 1)} aria-label="Move later"><ChevronRight size={17}/></button>
            </div>
          </div>
        </div>
      ))}
    </div>
    <small role="status">{message}</small>
  </div>;
}
