"use client";
import { RoomsView, protectedRoom } from "@/components/admin/spaces-directory";
import { createPhysicalRoomSchema, updatePhysicalRoomSchema } from "@/lib/room-configuration";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { HavenSkeletonCard, HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { normalizeAmenities, resolveRoomAmenities, hasConflictingAmenities, type RoomAmenitySet } from "@/lib/room-amenities";
import { ModalRows, SideRoom } from "@/components/ui/modal-parts";

// Configuration-only roster for physical rooms. Occupancy, housekeeping, and
// maintenance state belong to their own workflows and are shown read-only —
// nothing here can write them. Every save goes through the audited,
// version-checked catalog route.
type Room = {
  id: string; number: string; floor: number; type: string;
  status: string; housekeeping: string;
  wing: string | null; administrative_designation: string | null;
  administratively_active: boolean;
  deactivated_at: string | null; deactivation_reason: string | null;
  configuration_version: number;
  commitments: number;
  amenity_additions: string[];
  amenity_exclusions: string[];
  amenityDetails: RoomAmenitySet;
};
type RoomType = { id: string; name: string; active: boolean; archived_at?: string | null; amenities?: string[]; badge_color_key?: string | null };
type Draft = { number: string; type: string; floor: string; wing: string; designation: string; active: boolean; reason: string; amenityAdditions: string; amenityExclusions: string[]; acknowledgeAmenities: boolean };

const label = (value: unknown) => String(value ?? "").replaceAll("_", " ");
const day = (value: string | null) => (value ? String(value).slice(0, 10) : "");
const emptyDraft = (type: string): Draft => ({ number: "", type, floor: "", wing: "", designation: "", active: true, reason: "", amenityAdditions: "", amenityExclusions: [], acknowledgeAmenities: false });
const draftFrom = (room: Room): Draft => ({
  number: room.number, type: room.type, floor: String(room.floor ?? ""),
  wing: room.wing ?? "", designation: room.administrative_designation ?? "",
  active: room.administratively_active, reason: "",
  amenityAdditions: normalizeAmenities(room.amenity_additions).join(", "), amenityExclusions: normalizeAmenities(room.amenity_exclusions), acknowledgeAmenities: false,
});
// Why the row reads the way it does: the administrative switch and the
// operational picture are independent facts, so both are stated.
const adminLine = (room: Room) =>
  room.administratively_active
    ? "Active"
    : `Inactive — retired ${day(room.deactivated_at) || "earlier"}${room.deactivation_reason ? `: ${room.deactivation_reason}` : ""}`;

type RosterProps = { onClose: () => void; initialType?: string; onOpenTypes?: never }
  | { onOpenTypes: () => void; onClose?: never; initialType?: never };

export default function RoomRosterPanel({ onClose, initialType, onOpenTypes }: RosterProps) {
  const [reviewing, setReviewing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [reloadRequired, setReloadRequired] = useState(false);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [types, setTypes] = useState<RoomType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Room | null>(null); // null + open draft = create mode
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const feedback = useToasts();

  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => feedback.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) });
  const load = async () => {
    setLoading(true);
    try {
    const response = await fetchPublic("/api/catalog/rooms", { cache: "no-store" });
    const body = await readResponse(response);
    if (!response.ok) { setError(userMessage(body.error, "Unable to load the physical room roster.")); setLoading(false); return; }
    if (!Array.isArray(body.data) || !Array.isArray(body.roomTypes)) throw new Error("Incomplete room roster");
    setRooms(body.data);
    setTypes(body.roomTypes);
    setError("");
    } catch { setError("Unable to reach the room catalog. Check your connection and try again."); }
    finally {
    setLoading(false);
    }
  };
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, []);

  const selectable = types.filter((type) => !type.archived_at);
  // Physical rooms inherit the badge color from their room type (rooms.type is
  // the type name) — no per-room color anywhere.
  const colorOf = (typeName: string) => types.find((type) => type.name === typeName)?.badge_color_key ?? null;
  const openEditor = (room: Room) => { setEditing(room); setDraft(draftFrom(room)); };
  const openCreate = () => { setEditing(null); setDraft(emptyDraft(selectable.find(type => type.name === initialType)?.name ?? selectable[0]?.name ?? "")); };
  const closeEditor = () => { setEditing(null); setDraft(null); setReviewing(false); setSaveError(""); setReloadRequired(false); };
  const set = <K extends keyof Draft,>(key: K, value: Draft[K]) => { setSaveError(""); setDraft((prev) => (prev ? { ...prev, ...((key === "amenityAdditions" || key === "amenityExclusions") && { acknowledgeAmenities:false }), [key]: value } : prev)); };
  const amenityView = draft ? resolveRoomAmenities(types.find(type => type.name === draft.type)?.amenities, draft.amenityAdditions.split(",").filter(item => item.trim()), draft.amenityExclusions) : null;

  // Floors ascending, room number ascending inside a floor — the order someone
  // walking the building would use.
  const locked = !!editing && protectedRoom(editing);
  const creating = !editing;
  const changes = draft ? [
    ["Room", editing?.number, draft.number.trim()],
    ["Room type", editing?.type, draft.type],
    ["Floor", editing && String(editing.floor), draft.floor === "" ? "" : String(Number(draft.floor))],
    ["Wing", editing?.wing, draft.wing.trim()],
    ["Designation", editing?.administrative_designation, draft.designation.trim()],
    ["Inventory", editing && (editing.administratively_active ? "Active" : "Inactive"), draft.active ? "Active" : "Inactive"],
    ["Added amenities", normalizeAmenities(editing?.amenity_additions).join(", "), amenityView?.additions.join(", ")],
    ["Excluded amenities", normalizeAmenities(editing?.amenity_exclusions).join(", "), draft.amenityExclusions.join(", ")],
  ].filter(([, before, after]) => (before ?? "") !== (after ?? "")) : [];
  const needsReview = editing && editing.commitments > 0 && changes.some(([field]) => field?.endsWith("amenities"));
  const validate = () => {
    if (!draft) return "";
    if (creating && !draft.number.trim()) return "Enter a room number.";
    if (creating && rooms.some(room => room.number === draft.number.trim())) return "This room number is already in use.";
    if (!draft.type.trim()) return "Choose a room type.";
    const floor = Number(draft.floor);
    if (!draft.floor.trim() || !Number.isInteger(floor) || floor < 0 || floor > 200) return "Enter a whole floor number from 0 to 200.";
    if (hasConflictingAmenities(amenityView?.additions, draft.amenityExclusions)) return "An amenity cannot be both added and excluded.";
    if (needsReview && !draft.acknowledgeAmenities) return "Review the amenity changes for upcoming stays.";
    if (!changes.length) return "Make a change to continue.";
    if (!creating && draft.reason.trim().length < 3) return "Enter a reason of at least 3 characters.";
    return "";
  };
  const validation = validate();
  const save = async () => {
    if (!draft || validation || busy || reloadRequired) return;
    const payload = {
      ...(creating ? { number: draft.number.trim() } : {}),
      type: draft.type,
      floor: Number(draft.floor),
      wing: draft.wing.trim(),
      designation: draft.designation.trim(),
      active: draft.active,
      amenityAdditions: amenityView?.additions ?? [],
      amenityExclusions: draft.amenityExclusions,
      acknowledgeAmenities: draft.acknowledgeAmenities,
      ...(editing ? { reason: draft.reason.trim(), version: editing.configuration_version } : {}),
    };
    const result = (creating ? createPhysicalRoomSchema : updatePhysicalRoomSchema).safeParse(payload);
    if (!result.success) { setSaveError(result.error.issues[0].message); return; }
    setSaveError("");
    if (!reviewing) { setReviewing(true); return; }
    setBusy(true);
    try {
      const response = await fetchPublic(creating ? "/api/catalog/rooms" : `/api/catalog/rooms/${editing!.id}`, {
        method: creating ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setReloadRequired(body.outcome === "unknown" || response.status === 409);
        setSaveError(userMessage(body.error, "Unable to verify this change. Check the room before retrying."));
        return;
      }
      notify(creating ? `Room ${draft.number.trim()} added.` : `Room ${editing!.number} updated.`);
      closeEditor();
      await load();
    } catch { setSaveError("Save could not be verified. Reload the roster before retrying."); setReloadRequired(true); } finally { setBusy(false); }
  };

  const directory = error ? <div><HavenErrorAlert title="Roster unavailable" body={error} variant="internal"/>
      <button className="btn btn-soft" onClick={() => void load()} disabled={loading}>Retry</button></div> :
    loading && !rooms.length ? <div role="status" aria-label="Loading rooms"><HavenSkeletonCard hasHeader/></div> :
    <RoomsView rows={rooms} configure={openEditor} add={selectable.length && !loading ? openCreate : undefined}
      refresh={loading ? undefined : load} openTypes={onOpenTypes} embedded={!onOpenTypes} initialType={initialType}
      roomInfo={room => <>
        <RoomTypeBadge name={label(room.type)} colorKey={colorOf(room.type)}/>
        <small>{room.amenityDetails?.effective.length ?? 0} {room.amenityDetails?.effective.length === 1 ? "amenity" : "amenities"}{room.amenity_additions?.length || room.amenity_exclusions?.length ? " · Room overrides" : " · Inherited"}</small>
        {!room.administratively_active && <small>{adminLine(room)}</small>}
      </>} />;

  return (
    <>
      {onOpenTypes ? directory : <Modal isOpen onClose={onClose} title="Manage physical rooms" size="xl" className={draft ? "rooms-config is-editing" : "rooms-config"}
        description="Configuration changes are audited."
        footer={<div className="room-roster-foot">
          <button type="button" className="btn btn-accent" onClick={openCreate} disabled={loading || selectable.length === 0}><Plus size={15}/> Add physical room</button>
        </div>}>
        {directory}
      </Modal>}

      <ToastStack controller={feedback} />

      {draft && (
        <Modal isOpen className="room-config-edit" onClose={() => { if (!busy) closeEditor(); }} size="lg"
          aside={<>
            <h3>Proposed configuration</h3>
            <SideRoom top="Room" room={draft.number.trim()} line={draft.type} status={draft.active ? "Can be sold" : "Not for sale"} tone={draft.active ? "ok" : "bad"} />
            <ModalRows rows={[["Floor", draft.floor || "Not set"], draft.wing.trim() && ["Wing", draft.wing.trim()], draft.designation.trim() && ["Designation", draft.designation.trim()],
              ["Amenities", amenityView?.effective.length ?? 0]]} />
          </>}
          title={reviewing ? "Review room " + draft.number : editing ? `Edit Room ${editing.number}` : "Add physical room"}
          description={reviewing ? "Confirm the configuration before saving." : editing
            ? "Changes apply after review."
            : "New rooms enter the housekeeping workflow."}
          footer={<div className="form-actions">
            <button type="button" className="btn btn-soft" disabled={busy} onClick={() => {
              if (reviewing && !reloadRequired) { setReviewing(false); setSaveError(""); }
              else closeEditor();
            }}>{reviewing && !reloadRequired ? "Back to edit" : "Cancel"}</button>
            {reloadRequired ? <button className="btn btn-accent" onClick={() => { closeEditor(); void load(); }}>Reload roster</button> :
              <button type="button" className="btn btn-accent" onClick={save} disabled={busy || !!validation}>
                {busy && <Loader2 className="spin" size={15}/>} {reviewing ? editing ? "Save changes" : "Add room" : "Review changes"}
              </button>}
          </div>}>
          {saveError && <p role="alert">{saveError}</p>}
          {reviewing ? <div className="hs-review">
            {changes.map(([name,before,after]) => <div key={name}><strong>{name}</strong>
              {editing && <span>Before · {before || "None"}</span>}
              <b>{editing && "After · "}{after || "None"}</b></div>)}
            {editing && <p>Reason · {draft.reason.trim()}</p>}
          </div> : <div className="form-dialog hs-edit">
            <div className="form-row hs-edit-fields">
              <div className="form-field-wrapper">
                <label htmlFor="pr-number" className="form-label">Room number {!editing && <span className="required">*</span>}</label>
                {editing
                  ? <><p className="room-roster-fixed">{editing.number}</p><small className="muted">Room numbers are permanent.</small></>
                  : <><input id="pr-number" maxLength={20} className="form-input" type="text" value={draft.number} onChange={(event) => set("number", event.target.value)} placeholder="101"/><small className="muted">Room numbers are permanent — choose carefully.</small></>}
              </div>
              <div className="form-field-wrapper">
                <label htmlFor="pr-type" className="form-label">Room type <span className="required">*</span></label>
                <select id="pr-type" className="form-input" value={draft.type} onChange={(event) => set("type", event.target.value)} disabled={locked}>
                  {selectable.map((type) => <option key={type.id} value={type.name}>{type.name}{type.active ? "" : " · Unpublished"}</option>)}
                  {editing && !selectable.some((type) => type.name === editing.type) && <option value={editing.type}>{editing.type}</option>}
                </select>
                {locked && <small className="muted">Stay, assignment or hold on record. Resolve or reassign to change type or retire this room.</small>}
              </div>
              <div className="form-field-wrapper">
                <label htmlFor="pr-floor" className="form-label">Floor <span className="required">*</span></label>
                <input id="pr-floor" className="form-input" type="number" min={0} max={200} step={1} required value={draft.floor} onChange={(event) => set("floor", event.target.value)} placeholder="1"/>
              </div>
            </div>
            <div className="form-row">
              <div className="form-field-wrapper">
                <label htmlFor="pr-wing" className="form-label">Wing</label>
                <input id="pr-wing" maxLength={80} className="form-input" type="text" value={draft.wing} onChange={(event) => set("wing", event.target.value)} placeholder="Garden"/>
              </div>
              <div className="form-field-wrapper">
                <label htmlFor="pr-designation" className="form-label">Designation</label>
                <input id="pr-designation" maxLength={120} className="form-input" type="text" value={draft.designation} onChange={(event) => set("designation", event.target.value)} placeholder="Accessible"/>
              </div>
            </div>
            <div className="form-field">
              <label className="checkbox-option">
                <input type="checkbox" checked={draft.active} disabled={locked && !!editing?.administratively_active} onChange={(event) => set("active", event.target.checked)}/>
                <span>Part of sellable inventory</span>
              </label>
              <small className="muted">Clearing this retires the room from inventory. It is not a substitute for maintenance — report a work order for a room that is temporarily out of service.</small>
            </div>
            <fieldset className="form-field hs-amenities">
              <legend>Room amenities</legend>
              <p className="muted">Standard amenities follow {draft.type}. Only this room receives these additions or exclusions.</p>
              <div className="form-field-wrapper">
                <label htmlFor="pr-amenity-additions" className="form-label">Additional amenities</label>
                <input id="pr-amenity-additions" className="form-input" value={draft.amenityAdditions} onChange={event => set("amenityAdditions", event.target.value)} placeholder="Microwave, coffee machine" />
                <small className="muted">Comma-separated additions that stay with this room when its type changes.</small>
              </div>
              <p className="form-label">Exclude inherited amenities from this room</p>
              {amenityView?.standard.length ? amenityView.standard.map(item => <label key={item} className="checkbox-option"><input type="checkbox" checked={draft.amenityExclusions.some(value => value.toLowerCase() === item.toLowerCase())} onChange={event => set("amenityExclusions", event.target.checked ? [...draft.amenityExclusions, item] : draft.amenityExclusions.filter(value => value.toLowerCase() !== item.toLowerCase()))} /><span>{item}</span></label>) : <p className="muted">No standard amenities configured for this type.</p>}
              {amenityView?.dormantExclusions.map(item => <p key={item} className="muted">{item}: not part of this type; exclusion currently has no effect. <button type="button" className="table-action" onClick={() => set("amenityExclusions", draft.amenityExclusions.filter(value => value !== item))}>Clear exclusion</button></p>)}
              <p><strong>Effective amenities:</strong> {amenityView?.effective.join(" · ") || "None configured"}</p>
              <button type="button" className="btn btn-soft" onClick={() => setDraft(value => value ? { ...value, amenityAdditions: "", amenityExclusions: [], acknowledgeAmenities: false } : value)}>Restore type amenities</button>
              {needsReview && <label className="checkbox-option"><input type="checkbox" checked={draft.acknowledgeAmenities} onChange={event => set("acknowledgeAmenities", event.target.checked)} /><span>I reviewed the effects on upcoming stays. Existing booked amenity snapshots stay unchanged.</span></label>}
            </fieldset>
            {editing && (
              <p className="room-roster-ops-note">
                Room · {label(editing.status)} · Housekeeping · {label(editing.housekeeping)}. Not editable here.
              </p>
            )}
            {editing && (
            <div className="form-field">
              <div className="form-field-wrapper">
                <label htmlFor="pr-reason" className="form-label">Reason for change <span className="required">*</span></label>
                <input id="pr-reason" maxLength={500} className="form-input" type="text" value={draft.reason} onChange={(event) => set("reason", event.target.value)} placeholder="Audited with every save"/>
                <small className="muted">Required because changes to existing room configuration are audited.</small>
              </div>
            </div>
            )}
            <small role="status" className="hs-validation" data-ready={!validation}>{validation || "Ready to review"}</small>
          </div>}
        </Modal>
      )}
    </>
  );
}
