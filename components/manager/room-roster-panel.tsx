"use client";
import { RoomsView, TypePhoto, protectedRoom, type PhysicalRoom as Room, type PhysicalType as RoomType } from "@/components/admin/spaces-directory";
import { createPhysicalRoomSchema, updatePhysicalRoomSchema } from "@/lib/room-configuration";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, LockKeyhole } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { HavenSkeletonCard, HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { normalizeAmenities, resolveRoomAmenities, hasConflictingAmenities } from "@/lib/room-amenities";
import { ModalRows, SideRoom } from "@/components/ui/modal-parts";

// Configuration-only roster for physical rooms. Occupancy, housekeeping, and
// maintenance state belong to their own workflows and are shown read-only —
// nothing here can write them. Every save goes through the audited,
// version-checked catalog route.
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
  const reviewRef = useRef<HTMLDivElement>(null);
  useEffect(()=>{if(reviewing)reviewRef.current?.focus();},[reviewing]);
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
  const openEditor = (room: Room) => { if(loading)return; setEditing(room); setDraft(draftFrom(room)); };
  const openCreate = (type?: string, floor = "", wing = "") => {
    const name=selectable.find(t=>t.name===type)?.name??selectable[0]?.name??"";
    setEditing(null);
    setDraft({...emptyDraft(name),floor,wing});
  };
  const closeEditor = () => { setEditing(null); setDraft(null); setReviewing(false); setSaveError(""); setReloadRequired(false); };
  const set = <K extends keyof Draft,>(key: K, value: Draft[K]) => { setSaveError(""); setDraft((prev) => (prev ? { ...prev, ...((key === "amenityAdditions" || key === "amenityExclusions") && { acknowledgeAmenities:false }), [key]: value } : prev)); };
  const amenityView = draft ? resolveRoomAmenities(types.find(type => type.name === draft.type)?.amenities, draft.amenityAdditions.split(",").filter(item => item.trim()), draft.amenityExclusions) : null;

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

  const directory = error ? <div className="si-workspace rm-app">
    <HavenErrorAlert title="Roster unavailable" body={error} variant="internal"/>
    <button type="button" className="si-button" onClick={() => void load()} disabled={loading}>Retry</button>
  </div> : loading && !rooms.length ? <div role="status" aria-label="Loading rooms"><HavenSkeletonCard hasHeader/></div> :
    <RoomsView rows={rooms} types={types} configure={openEditor}
      add={selectable.length && !loading ? openCreate : undefined}
      refresh={loading ? undefined : load} openTypes={onOpenTypes} initialType={initialType}
      adminLine={adminLine} badge={room=><RoomTypeBadge name={label(room.type)} colorKey={colorOf(room.type)}/>} />;

  const roomType = types.find(t=>t.name===draft?.type);
  return <>
    {onOpenTypes ? directory : <Modal isOpen onClose={onClose} title="Physical rooms" size="xl"
      confirmDiscard={false} className={draft ? "rooms-config is-editing" : "rooms-config"}
      footer={<ModalCloseButton/>}>{directory}</Modal>}
    <ToastStack controller={feedback}/>
    {draft&&amenityView&&(
      <Modal isOpen className="staff-task-dialog room-config-edit" onClose={()=>{if(!busy)closeEditor();}} size="lg"
        unsaved={reviewing || (!!editing && changes.length>0)} confirmDiscard={!reloadRequired}
        closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy}
        aside={<>
          <TypePhoto type={roomType} name={draft.type}/>
          <SideRoom top="Room" room={draft.number.trim()} line={draft.type} status={draft.active?"Active inventory":"Not for sale"} tone={draft.active?"ok":"bad"}/>
          <ModalRows rows={[["Floor", draft.floor || "Not set"], draft.wing.trim() && ["Wing", draft.wing.trim()], draft.designation.trim() && ["Designation", draft.designation.trim()],
            ["Amenities", amenityView.effective.length]]}/>
        </>}
        title={reviewing ? "Review room "+draft.number : editing ? "Configure room "+editing.number : "Add physical room"}
        description={reviewing||editing?undefined:"New rooms enter housekeeping."}
        footer={<div className="staff-task-actions">
          {reviewing&&!reloadRequired ?
            <button type="button" className="btn btn-soft" disabled={busy} onClick={()=>{setReviewing(false);setSaveError("");}}>Back to edit</button> :
            <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
          {reloadRequired?<button type="button" className="btn btn-accent" onClick={()=>{closeEditor();void load();}}>Reload roster</button>:
            <button type="button" className="btn btn-accent" onClick={save} disabled={busy||!!validation}>
              {busy?<Loader2 className="spin" size={16} aria-hidden/>:null}
              {busy?"Saving…":reviewing?editing?"Save changes":"Add room":"Review changes"}
            </button>}
        </div>}>
        {saveError&&<p className="rm-error" role="alert">{saveError}</p>}
        {reviewing?<div className="rm-review" tabIndex={-1} ref={reviewRef}>
          <dl>{changes.map(([name,before,after])=>
            <div key={name}><dt>{name}</dt><dd>
              {editing&&<span>Before · {before||"None"}</span>}
              <b>{editing&&"After · "}{after||"None"}</b>
            </dd></div>)}</dl>
          {editing&&<p><b>Reason</b><br/>{draft.reason.trim()}</p>}
          {needsReview&&<p>Existing bookings keep the amenities promised at booking.</p>}
          {!draft.active&&<p className="rm-warning">This room will be outside sellable inventory.</p>}
        </div>:<div className="rm-edit">
          {locked&&<p className="rm-warning"><LockKeyhole size={16} aria-hidden/>A stay, assignment or hold protects this room. Resolve or reassign to change type or retire it.</p>}
          <div className="rm-pair">
            <div className="rm-field">
              <label htmlFor="pr-number">Room number</label>
              {editing?<p className="room-roster-fixed">{editing.number}</p>:<>
                <input id="pr-number" required maxLength={20} className="form-input" value={draft.number} onChange={e=>set("number",e.target.value)} placeholder="101"/>
                <small>Room numbers are permanent.</small>
              </>}
            </div>
            <div className="rm-field">
              <label htmlFor="pr-type">Room type</label>
              <select id="pr-type" className="form-input" required disabled={locked} value={draft.type} onChange={e=>set("type",e.target.value)}>
                {selectable.map(t=><option key={t.id} value={t.name}>{t.name}{t.active?"":" · Unpublished"}</option>)}
                {editing&&!selectable.some(t=>t.name===editing.type)&&<option value={editing.type}>{editing.type}</option>}
              </select>
            </div>
            <div className="rm-field">
              <label htmlFor="pr-floor">Floor</label>
              <input id="pr-floor" required type="number" min={0} max={200} step={1} className="form-input" value={draft.floor} onChange={e=>set("floor",e.target.value)} placeholder="1"/>
            </div>
            <div className="rm-field">
              <label htmlFor="pr-wing">Wing</label>
              <input id="pr-wing" maxLength={80} className="form-input" value={draft.wing} onChange={e=>set("wing",e.target.value)} placeholder="Optional"/>
            </div>
          </div>
          <div className="rm-field">
            <label htmlFor="pr-designation">Designation</label>
            <input id="pr-designation" maxLength={120} className="form-input" value={draft.designation} onChange={e=>set("designation",e.target.value)} placeholder="Optional, e.g. Accessible"/>
          </div>
          <label className="rm-check">
            <input type="checkbox" checked={draft.active} disabled={locked&&!!editing?.administratively_active} onChange={e=>set("active",e.target.checked)}/>
            Part of sellable inventory
          </label>
          {!draft.active&&<p className="rm-warning">Inactive rooms cannot be sold. Use a maintenance order for temporary repairs.</p>}
          <details className="rm-options">
            <summary><span>Room amenities</span><span>{amenityView.effective.length} included <ChevronDown size={16} aria-hidden/></span></summary>
            <div className="rm-edit">
              <p>Uncheck a standard amenity to remove it from this room.</p>
              {amenityView.standard.length?<div className="rm-pair">{amenityView.standard.map(item=>{
                const excluded=draft.amenityExclusions.some(x=>x.toLowerCase()===item.toLowerCase());
                return <label key={item} className="rm-check"><input type="checkbox" checked={!excluded}
                  onChange={e=>set("amenityExclusions",e.target.checked?draft.amenityExclusions.filter(x=>x.toLowerCase()!==item.toLowerCase()):[...draft.amenityExclusions,item])}/>{item}</label>;
              })}</div>:<p>No standard amenities for this type.</p>}
              {amenityView.dormantExclusions.map(item=><div key={item} className="rm-line">
                <span>{item} · Exclusion inactive for this type</span>
                <button className="rm-link" type="button" onClick={()=>set("amenityExclusions",draft.amenityExclusions.filter(x=>x!==item))}>Clear exclusion</button>
              </div>)}
              <div className="rm-field">
                <label htmlFor="pr-amenity-additions">Additional amenities</label>
                <input id="pr-amenity-additions" className="form-input" value={draft.amenityAdditions} onChange={e=>set("amenityAdditions",e.target.value)} placeholder="Microwave, coffee machine"/>
                <small>Separate with commas. These stay with the room if its type changes.</small>
              </div>
              <p><b>In this room</b><br/>{amenityView.effective.join(" · ")||"None configured"}</p>
              <button type="button" className="rm-link" onClick={()=>setDraft({...draft,amenityAdditions:"",amenityExclusions:[],acknowledgeAmenities:false})}>Restore type amenities</button>
            </div>
          </details>
          {needsReview&&<label className="rm-check"><input type="checkbox" checked={draft.acknowledgeAmenities} onChange={e=>set("acknowledgeAmenities",e.target.checked)}/>
            I reviewed the effects on upcoming stays. Existing bookings keep the amenities promised at booking.
          </label>}
          {editing && (
            <div className="rm-field">
              <label htmlFor="pr-reason">Reason for change</label>
              <input id="pr-reason" maxLength={500} required className="form-input" value={draft.reason} onChange={e=>set("reason",e.target.value)} placeholder="What changed?" aria-describedby="pr-reason-note"/>
              <small id="pr-reason-note">Required because changes to existing room configuration are audited.</small>
            </div>
          )}
          {editing&&<p className="room-roster-ops-note">Room · {label(editing.status)} · Housekeeping · {label(editing.housekeeping)}. Not editable here.</p>}
          {validation&&<small role="status">{validation}</small>}
        </div>}
      </Modal>
    )}
  </>;
}
