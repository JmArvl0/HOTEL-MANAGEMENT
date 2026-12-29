"use client";

import Image from "next/image";
import { useState } from "react";
import { Archive, ArrowUpRight, BedDouble, Building2, CalendarRange, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Eye, EyeOff, ImageOff, Images, Maximize, Pencil, Users, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { roomPhotoNeedsDirectUrl, roomPhotosFor } from "@/lib/room-images";
import type { RoomType, Proposal } from "./room-catalog-panel";
import "./room-studio.css";

const format = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const peso = (value: unknown) => format.format(Number(value || 0));
const stamp = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" });
const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? stamp.format(new Date(value)) : "";
const gallery = (room: RoomType) => roomPhotosFor(room.photo_urls, room.name, { localSamples: true });

function Picture({ src, large = false }: { src: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="rs-unavailable"><ImageOff size={21}/>Image unavailable</span> :
    <Image src={src} alt="" width={large ? 960 : 540} height={large ? 480 : 270}
      sizes={large ? "(max-width: 820px) 96vw, 800px" : "(max-width: 670px) 94vw, (max-width: 1200px) 42vw, 32vw"}
      unoptimized={roomPhotoNeedsDirectUrl(src)} onError={() => setFailed(true)} />;
}

function Publication({ room }: { room: RoomType }) {
  const active = room.active && !room.archived_at;
  return <span className="rs-publication" data-live={!!active}>
    {room.archived_at ? <><Archive size={14}/>Archived</> : active ? <><CircleCheck size={14}/>Published</> : <><EyeOff size={14}/>Unpublished</>}
  </span>;
}

function Facts({ room }: { room: RoomType }) {
  return <div className="rs-facts">
    <span><Users size={15}/>{room.max_guests} {Number(room.max_guests) === 1 ? "guest" : "guests"}</span>
    {room.beds && <span><BedDouble size={16}/>{room.beds.replaceAll("_", " ")}</span>}
    {!!room.size_sqm && <span><Maximize size={14}/>{room.size_sqm} m²</span>}
  </div>;
}

type Actions = { preview: () => void; photos: () => void; plans: () => void };
type Base = Actions & { room: RoomType; pending?: Proposal };
export function StudioCard({ room, pending, details, preview, photos, plans }: Base & { details: (index: number) => void }) {
  const sources = gallery(room);
  const [pos, setPos] = useState(0);
  const index = pos % sources.length;
  const count = room.photo_urls?.filter(url => url.trim()).length;
  const plan = !!room.room_rate_plans?.length;
  const open = () => details(index);
  const move = (by: number) => setPos((index + sources.length + by) % sources.length);
  return <article className="rs-tile">
    <div className="rs-cover">
      <button type="button" className="rs-open" aria-label={`View ${room.name}, photo ${index + 1} of ${sources.length}`} onClick={open}>
        <Picture src={sources[index]} key={sources[index]}/>
      </button>
      <Publication room={room}/>
      {sources.length > 1 && <>
        <button type="button" className="rs-step" aria-label={"Previous photo of " + room.name} onClick={() => move(-1)}><ChevronLeft size={18}/></button>
        <button type="button" className="rs-step rs-next" aria-label={"Next photo of " + room.name} onClick={() => move(1)}><ChevronRight size={18}/></button>
      </>}
      <button type="button" className="rs-count" aria-label={(room.archived_at ? "Preview photos for " : "Manage photos for ") + room.name}
        onClick={room.archived_at ? preview : photos}><Images size={15}/>{count || "Sample"}</button>
    </div>
    <div className="rs-tile-body">
      <h2><button type="button" onClick={open}>{room.name}<ArrowUpRight size={19}/></button></h2>
      <Facts room={room}/>
      <div className="rs-bottom">
        <span>{Number(room.base_rate) > 0 ? <><strong>{peso(room.base_rate)}</strong> / night</> : "Rate not set"}</span>
        {!room.archived_at && (pending || plan) ?
          <button type="button" onClick={pending ? open : plans} className="rs-pending"><Clock3 size={15}/>{pending ? "Rate pending" : "Plan pending"}</button>
          : <button type="button" onClick={preview}><Eye size={16}/> Preview</button>}
      </div>
    </div>
  </article>;
}

type DetailProps = Base & {
  index: number; close: () => void; edit: () => void; roster: () => void; hint?: string;
  review?: (decision: "approve" | "reject") => void; propose?: () => void; archive?: () => void;
  busy: boolean;
};
export function StudioDetail({room, index, close, edit, roster, hint, photos, plans, preview, pending, review, propose, archive, busy}: DetailProps) {
  const sources = gallery(room);
  const [pos, setPos] = useState(index);
  const selected = pos % sources.length;
  const history = [...(room.room_rate_proposals ?? [])].filter(p => p.status !== "pending").sort((a,b) => b.created_at.localeCompare(a.created_at));
  const amenities = Array.isArray(room.amenities) ? room.amenities.map(String) : [];
  const archived = !!room.archived_at;
  const color = room.badge_color_key;
  const [showBlockers, setShowBlockers] = useState(false);
  const active = room.activeRooms ?? 0;
  const blocked = !!pending || active > 0;
  return <Modal isOpen title={room.name} size="lg" className="rs-detail" onClose={close} confirmDiscard={false}
    titleSuffix={<Publication room={room}/>}
    footer={<div className="form-actions">
      <button type="button" className="btn btn-soft" onClick={preview}><Eye size={16}/> Guest preview</button>
      {!archived && <button type="button" className="btn btn-accent" onClick={edit} disabled={busy}><Pencil size={16}/> Edit room type</button>}
    </div>}>
    <div className="rs-inspector">
      <div className="rs-media">
        <button type="button" className="rs-open" aria-label="Open guest preview" onClick={preview}><Picture key={sources[selected]} src={sources[selected]} large/></button>
        {!room.photo_urls?.length && <span className="rs-sample">Sample photos</span>}
        {sources.length > 1 && <div className="rs-thumbs" role="group" aria-label="Room photos">
          {sources.map((src,i) => <button type="button" key={i} aria-label={"Photo " + (i + 1)} aria-pressed={selected === i} onClick={() => setPos(i)}>
            <Image src={src} alt="" width={60} height={42} unoptimized={roomPhotoNeedsDirectUrl(src)}/>
          </button>)}
        </div>}
      </div>
      <div className="rs-overview">
        <Facts room={room}/>
        <div><small>Base rate per night</small><strong>{Number(room.base_rate) ? peso(room.base_rate) : "Not set"}</strong></div>
      </div>
      {archived ? <p className="rs-note">Archived {date(room.archived_at)}{room.archive_reason && " · " + room.archive_reason}</p> :
        <>
          {pending && <div className="rs-review">
            <div><strong><Clock3 size={17}/>{peso(pending.proposed_rate)} proposed</strong><p>{pending.reason}</p>
            <small>{date(pending.created_at)}{!room.active && " · Approval publishes this room type"}</small></div>
            {review ? <div className="rs-decision">
              <button type="button" className="btn btn-soft" disabled={busy} onClick={() => review("reject")}><X size={15}/> Reject</button>
              <button type="button" className="btn btn-accent" disabled={busy} onClick={() => review("approve")}><Check size={15}/> Approve rate</button>
            </div> : <b>Awaiting approval</b>}
          </div>}
          {!pending && hint && <p className="rs-note">{hint}</p>}
          <div className="rs-tools">
            <button type="button" disabled={busy} onClick={photos}><Images/><span>Photos<small>{room.photo_urls?.length ? room.photo_urls.length + " saved" : "Add photos"}</small></span><ChevronRight/></button>
            <button type="button" disabled={busy} onClick={roster}><Building2/><span>Rooms<small>{active} of {room.physicalRooms ?? 0} active</small></span><ChevronRight/></button>
            <button type="button" disabled={busy} onClick={plans}><CalendarRange/><span>Rate plans<small>{room.room_rate_plans?.length ? "Review pending" : "Dated prices"}</small></span><ChevronRight/></button>
          </div>
        </>}
      <details><summary>About this room</summary>
        <p>{room.description}</p>
        {!!amenities.length && <p>{amenities.join(" · ")}</p>}
        {color && <RoomTypeBadge name={color[0].toUpperCase()+color.slice(1)} colorKey={color}/>}
        <small>Version {room.version} · Changes are audited</small>
      </details>
      {!!history.length && <details><summary>Rate history</summary>{history.map(p => <div key={p.id} className="rs-record">
        <strong>{peso(p.proposed_rate)} · {p.status}</strong><small>{date(p.decided_at ?? p.created_at)}</small>
        <p>{p.reason}</p>{p.decision_reason && <p>Decision · {p.decision_reason}</p>}
      </div>)}</details>}
      {!archived && !pending && propose && <button type="button" className="rs-text" disabled={busy} onClick={propose}>Propose new rate <ArrowUpRight size={16}/></button>}
      {!archived && archive && <div>
        <button type="button" className="rs-text rs-archive" disabled={busy} aria-expanded={blocked ? showBlockers : undefined}
          onClick={blocked ? () => setShowBlockers(!showBlockers) : archive}><Archive size={16}/> Archive room type</button>
        {blocked && showBlockers && <div className="rs-note" role="status">
          {pending && <p>Review the pending base rate before archiving.</p>}
          {active > 0 && <p>Reassign or deactivate {active === 1 ? "the active room" : `the ${active} active rooms`} first.</p>}
          {active > 0 && <button type="button" className="rs-text" onClick={roster}>View rooms <ChevronRight size={15}/></button>}
        </div>}
      </div>}
    </div>
  </Modal>;
}
