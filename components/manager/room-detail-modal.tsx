"use client";

import { Equipment } from "@/components/maintenance/equipment";
import { RepairHistory } from "@/components/maintenance/repair-history";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import Image from "next/image";

import { userMessage } from "@/lib/errors";
import { useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ArrowUpRight, QrCode, BedDouble, CalendarDays, ClipboardCheck, DoorOpen, Wrench } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { canViewGuestContact } from "@/lib/permissions";
import { deskTime } from "@/lib/haven-today";
import "./room-record.css";
import { HavenSkeleton } from "@/components/ui/haven-skeleton";
import { formatPeso, formatStayDate } from "@/lib/format";
import { hotelToday } from "@/lib/booking";
import { roomPhotoNeedsDirectUrl, roomPrimary } from "@/lib/room-images";
import type { RecordItem, Role } from "@/lib/types";
import {RoomDiscrepancyReporter} from "./room-discrepancy-panel";

export type RoomDetail = {
  room: RecordItem;
  roomType: RecordItem | null;
  bookingVisible: boolean;
  currentStay: RecordItem | null;
  nextReservation: RecordItem | null;
  assignments: RecordItem[];
  tasks: RecordItem[];
  orders: RecordItem[];
  blocked: boolean;
};

const label = (value: unknown) => String(value ?? " ").replaceAll("_", " ");
const day = (value: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? formatStayDate(String(value)) : label(value);
const sentence = (value: unknown) => label(value).replace(/^./, first => first.toUpperCase());
const when = (value: unknown) => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? label(value) : date.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
};

// Readiness explained from current authoritative state only — no recreated
// state machine, no synthetic history.
function readiness(room: RecordItem, blocked: boolean) {
  if (blocked) return "Maintenance must close the repair before this room can be assigned.";
  if (room.administratively_active === false) return "Inactive in inventory.";
  if (["maintenance", "out_of_service"].includes(String(room.status))) return "Out of service.";
  if (room.status === "occupied") return "Occupied until checkout.";
  if (room.housekeeping === "inspection") return "Waiting for manager inspection.";
  if (room.housekeeping === "reclean_required") return "A second clean is required.";
  if (room.status === "dirty" || room.housekeeping === "dirty") return "Turnover cleaning required.";
  if (room.status === "reserved") return "Held for an upcoming arrival.";
  if (room.status === "available" && room.housekeeping === "clean") return "Ready for assignment checks.";
  return sentence(room.status);
}

export type RoomDetailAction = { primary?: boolean; label: string; hint?: string; onSelect: () => void };

export default function RoomDetailModal({ sheet, room, role, onClose, onViewReservation, onViewGuest, initialTab = "overview", actions = [], onSendBack }: { room: RecordItem; role?: Role; onViewGuest?: (guestId: string) => void; onClose: () => void; onViewReservation: (reservationId: string) => void; sheet?: boolean; initialTab?: "overview" | "maintenance" | "housekeeping"; actions?: RoomDetailAction[]; /** Manager only: a Ready room can go back for cleaning. */ onSendBack?: (room: RecordItem) => void }) {
  const [detail, setDetail] = useState<RoomDetail | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<string>(initialTab);
  const [expanded, setExpanded] = useState<Record<string, number>>({});
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // The parent remounts this modal per room (key={room.id}), so state starts
  // fresh for every room; the effect only owns the fetch lifecycle.
  useEffect(() => {
    let active = true;
    fetchPublic(`/api/staff/rooms/${room.id}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await readResponse(response);
        if (!active) return;
        if (response.ok) setDetail(body.data);
        else setError(userMessage(body.error, "Unable to load room details."));
      })
      .catch(() => { if (active) setError("Unable to load room details."); });
    return () => { active = false; };
  }, [room.id]);

  const tabs = detail
    ? ([["overview", "Overview", BedDouble], ...(detail.bookingVisible ? [["booking", "Booking activity", CalendarDays]] : []), ["housekeeping", "Housekeeping", ClipboardCheck], ["maintenance", "Maintenance", Wrench]] as [string, string, React.ElementType][])
    : [];

  const shown = (key: string, count = 6) => expanded[key] ?? count;
  const current = detail?.room;
  const canSendBack = Boolean(onSendBack && current && !detail.blocked && !detail.currentStay && current.housekeeping === "clean" && ["available", "reserved"].includes(String(current.status)));

  const info = current ?? room;
  const placard = info.id && info.administratively_active !== false && role && ["front_desk", "manager", "owner", "admin", "maintenance", "housekeeping"].includes(role)
    ? "/qr-placard/" + encodeURIComponent(String(info.id)) : null;
  return (
    <Modal isOpen className={sheet ? "room-record room-dossier-sheet" : "room-record"} onClose={onClose} title={`Room ${label(info.number)}`} description={`${label(info.type)}${info.floor != null ? ` · Floor ${label(info.floor)}` : ""}${info.wing ? ` · ${label(info.wing)} wing` : ""}`} size="xl" footer={
      actions.length > 0 || canSendBack || placard ? <div className="reservation-detail-actions">
        {placard && <a className="btn btn-soft" href={placard} target="_blank" rel="noopener noreferrer"><QrCode size={17} aria-hidden />Room placard</a>}
        {canSendBack && <button type="button" className="btn btn-soft" onClick={() => onSendBack?.(current!)}>Send back for cleaning</button>}
        {actions.map((action) => <button key={action.label} type="button" className={action.primary ? "btn btn-accent" : "btn btn-soft"} title={action.hint} onClick={action.onSelect}>{action.label}</button>)}
      </div> : undefined
    }>
      <div className="room-detail">
        {error && <div className="empty"><h3>Room details unavailable</h3><p>{error}</p></div>}
        {!error && !detail && (
          <div className="room-skeleton" aria-label="Loading room details" role="status">
            <span className="room-skeleton-tabs"><HavenSkeleton width={110} height={31} radius={999} /><HavenSkeleton width={110} height={31} radius={999} /><HavenSkeleton width={110} height={31} radius={999} /><HavenSkeleton width={110} height={31} radius={999} /></span>
            <span className="room-skeleton-grid">{Array.from({ length: 8 }, (_, index) => <HavenSkeleton key={index} height={118} />)}</span>
          </div>
        )}

        {detail && (
          <>
            <header className="room-snapshot">
              <div><StatusBadge status={String(info.status)} label={sentence(info.status)} />
                <strong>{readiness(info, detail.blocked)}</strong>
              </div>
              <dl>
                <div><dt>Housekeeping</dt><dd>{sentence(info.housekeeping || "Unknown")}</dd></div>
                <div><dt>Repairs</dt><dd>{detail.blocked ? "Open repair" : "None blocking"}</dd></div>
                {role !== "housekeeping" && info.rate != null && <div><dt>Nightly rate</dt><dd>{formatPeso(Number(info.rate))}</dd></div>}
                {info.administratively_active === false && <div><dt>Inventory</dt><dd>Inactive</dd></div>}
              </dl>
            </header>
            <SlidingRail active={tab} role="tablist" aria-label="Room detail sections">
              {tabs.map(([key, text, Icon]) => (
                <button key={key} ref={(element) => { tabRefs.current[key] = element; }} role="tab" id={`room-tab-${key}`} aria-selected={tab === key} aria-controls={`room-panel-${key}`} tabIndex={tab === key ? 0 : -1} className={tab === key ? "active" : ""} onClick={() => setTab(key)}><Icon size={14} aria-hidden="true" />{text}</button>
              ))}
            </SlidingRail>

            {tab === "overview" && <OverviewPanel detail={detail} onViewGuest={role && canViewGuestContact(role) ? onViewGuest : undefined} housekeeping={role === "housekeeping"} onViewReservation={onViewReservation} onReview={(section) => { setTab(section); requestAnimationFrame(() => tabRefs.current[section]?.focus()); }} />}
            {tab === "booking" && <BookingPanel detail={detail} onViewReservation={onViewReservation} shown={shown("booking")} onShowMore={() => setExpanded((state) => ({ ...state, booking: (state.booking ?? 6) + 9 }))} />}
            {tab === "housekeeping" && <HousekeepingPanel detail={detail} shown={shown("housekeeping")} onShowMore={() => setExpanded((state) => ({ ...state, housekeeping: (state.housekeeping ?? 6) + 9 }))} />}
            {tab === "maintenance" && <MaintenancePanel evidence={role==="maintenance" || role==="manager"} detail={detail} shown={shown("maintenance")} onShowMore={() => setExpanded((state) => ({ ...state, maintenance: (state.maintenance ?? 6) + 9 }))} />}
            {role && <RoomDiscrepancyReporter roomId={String(info.id ?? room.id)} roomNumber={String(info.number ?? room.number)}
              roomStatus={String(info.status ?? "")} taskId={typeof room.sourceTaskId === "string" ? room.sourceTaskId : undefined} role={role} />}
          </>
        )}
      </div>
    </Modal>
  );
}

function OverviewPanel({ detail, housekeeping, onViewReservation, onViewGuest, onReview }: { onViewGuest?: (guestId: string) => void; detail: RoomDetail; housekeeping: boolean; onViewReservation: (reservationId: string) => void; onReview: (section: "housekeeping" | "maintenance") => void }) {
  const { room, roomType, currentStay, nextReservation, blocked } = detail;
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const photos = roomType?.photo_urls as string[] | undefined;
  const photo = housekeeping ? photos?.find(url => url.trim()) : roomPrimary(photos, String(room.type));
  const amenities = (roomType?.amenities ?? room.amenities) as unknown as string[] | null;
  const guest = (stay: RecordItem) => onViewGuest && stay.guest_id ?
    <button className="room-guest-link" type="button" onClick={() => onViewGuest(String(stay.guest_id))}>
      {label(stay.guest_name)} <ArrowUpRight size={15} aria-hidden="true" />
    </button> : label(stay.guest_name);
  return (
    <div id="room-panel-overview" role="tabpanel" aria-labelledby="room-tab-overview">
      <div className="room-operational-actions">
        {(blocked || ["maintenance", "out_of_service"].includes(String(room.status))) && <button type="button" className="btn btn-soft" onClick={() => onReview("maintenance")}>Review maintenance</button>}
        {Boolean(room.housekeeping && room.housekeeping !== "clean") && <button type="button" className="btn btn-soft" onClick={() => onReview("housekeeping")}>Review turnover</button>}
      </div>
      {detail.bookingVisible && <div className="room-detail-grid room-live-stays">
        {(currentStay || !nextReservation) && <section>
          <h3>Current stay</h3>
          {currentStay ? <>
            <dl>
              <div><dt>Guest</dt><dd>{guest(currentStay)}</dd></div>
              <div><dt>Reference</dt><dd>{label(currentStay.confirmation_number || currentStay.id)}</dd></div>
              <div><dt>Dates</dt><dd>{day(currentStay.check_in)} to {day(currentStay.check_out)}</dd></div>
              {currentStay.checked_in_at ? <div><dt>Checked in</dt><dd>{when(currentStay.checked_in_at)}</dd></div> : null}
            </dl>
            <button className="btn btn-soft" onClick={() => onViewReservation(String(currentStay.id))}><DoorOpen size={14} /> View reservation</button>
          </> : <p className="room-detail-note">No guest in house.</p>}
        </section>}
        {(nextReservation || !currentStay) && <section>
          <h3>Next arrival</h3>
          {nextReservation ? <>
            <dl>
              <div><dt>Guest</dt><dd>{guest(nextReservation)}</dd></div>
              <div><dt>Reference</dt><dd>{label(nextReservation.confirmation_number || nextReservation.id)}</dd></div>
              <div><dt>Arrival</dt><dd>{day(nextReservation.check_in)}</dd></div>
              {Boolean(nextReservation.expected_arrival) && <div><dt>Expected time</dt><dd>{/^\d{2}:\d{2}/.test(String(nextReservation.expected_arrival)) ? deskTime(String(nextReservation.expected_arrival)) : label(nextReservation.expected_arrival)}</dd></div>}
              <div><dt>Departure</dt><dd>{day(nextReservation.check_out)}</dd></div>
              <div><dt>Status</dt><dd><StatusBadge status={String(nextReservation.status)} label={label(nextReservation.status)} /></dd></div>
            </dl>
            <button className="btn btn-soft" onClick={() => onViewReservation(String(nextReservation.id))}><DoorOpen size={14} /> View next reservation</button>
          </> : <p className="room-detail-note">No arrival assigned.</p>}
        </section>}
      </div>}
      <details className="room-specs" open={housekeeping || undefined}>
        <summary>Room details &amp; amenities</summary>
        <div className="room-detail-grid">
        {photo && photo !== failedPhoto
          ? <Image className="room-detail-photo" src={photo} alt={`${label(room.type)} room type`}
            width={900} height={450} sizes="(max-width: 640px) 90vw, 780px" style={{ height: "auto" }}
            unoptimized={roomPhotoNeedsDirectUrl(photo)} onError={housekeeping ? () => setFailedPhoto(photo) : undefined} />
          : housekeeping && <div className="room-photo-fallback" aria-hidden="true"><BedDouble size={25} /></div>}
        <section>
          <h3>{label(room.type)}</h3>
          {roomType ? <dl>
            {roomType.max_guests ? <div><dt>Max guests</dt><dd>{label(roomType.max_guests)}</dd></div> : null}
            {roomType.beds ? <div><dt>Beds</dt><dd>{label(roomType.beds)}</dd></div> : null}
            {roomType.size_sqm ? <div><dt>Size</dt><dd>{label(roomType.size_sqm)} sqm</dd></div> : null}
            {roomType.base_rate ? <div><dt>Base rate</dt><dd>{formatPeso(Number(roomType.base_rate))}</dd></div> : null}
          </dl> : <p className="room-detail-note">No room-type profile is recorded for {label(room.type)}.</p>}
          {roomType?.description ? <p className="room-detail-note">{label(roomType.description)}</p> : null}
          {Array.isArray(amenities) && amenities.length > 0 && <p className="room-detail-note"><strong>Amenities:</strong> {amenities.map(label).join(", ")}</p>}
        </section>
        </div>
      </details>
    </div>
  );
}

function BookingPanel({ detail, onViewReservation, shown, onShowMore }: { detail: RoomDetail; onViewReservation: (reservationId: string) => void; shown: number; onShowMore: () => void }) {
  const today = hotelToday();
  // Assignments carry their reservation embedded; the Current-stay group renders the
  // in-house reservation directly, so both shapes flow through one row renderer.
  const reservationOf = (item: RecordItem): RecordItem => ((item as unknown as { reservation?: RecordItem | null }).reservation ?? item);
  const groups: [string, RecordItem[]][] = [
    ["Current stay", detail.currentStay ? [detail.currentStay] : []],
    ["Upcoming", detail.assignments.filter((a) => a.status === "active" && String(reservationOf(a).status) !== "checked_in" && String(a.check_in) >= today).sort((a, b) => String(a.check_in).localeCompare(String(b.check_in)))],
    ["Recent", detail.assignments.filter((a) => !(a.status === "active" && String(a.check_in) >= today))],
  ];
  const empty = groups.every(([, items]) => items.length === 0);
  return (
    <div id="room-panel-booking" role="tabpanel" aria-labelledby="room-tab-booking">
      {empty && <div className="empty"><h3>No booking history recorded</h3><p>This room has no reservation assignments on record yet.</p></div>}
      {groups.filter(([, items]) => items.length > 0).map(([title, items]) => <section key={title} className="room-detail-section">
        <h3>{title}</h3>
        {items.slice(0, title === "Current stay" ? 1 : shown).map((item) => {
          const reservation = reservationOf(item);
          return <div className="room-detail-row" key={String(item.id)}>
            <div>
              <b>{label(reservation.guest_name)}</b>
              <small>{label(reservation.confirmation_number || reservation.id)} · {day(reservation.check_in)} to {day(reservation.check_out)}</small>
              {reservation.checked_in_at ? <small>Checked in {when(reservation.checked_in_at)}</small> : null}
              {reservation.checked_out_at ? <small>Checked out {when(reservation.checked_out_at)}</small> : null}
              {item.reason ? <small>{label(item.reason)}{item.is_upgrade ? " · upgrade" : ""}</small> : null}
            </div>
            <div className="room-detail-row-side">
              <StatusBadge status={String(reservation.status)} label={label(reservation.status)} />
              {String(item.status) !== String(reservation.status) && <StatusBadge status="" label={label(item.status)} />}
              <button className="table-action action-neutral" onClick={() => onViewReservation(String(reservation.id))}>View</button>
            </div>
          </div>;
        })}
        {title !== "Current stay" && items.length > shown && <button className="room-detail-more" onClick={onShowMore}>Show more ({items.length - shown} remaining)</button>}
      </section>)}
    </div>
  );
}

function HousekeepingPanel({ detail, shown, onShowMore }: { detail: RoomDetail; shown: number; onShowMore: () => void }) {
  return (
    <div id="room-panel-housekeeping" role="tabpanel" aria-labelledby="room-tab-housekeeping">
      {detail.tasks.length === 0 ? <div className="empty"><h3>No housekeeping history</h3><p>No room-care tasks have been recorded for this room.</p></div> :
        <section className="room-detail-section">
          {detail.tasks.slice(0, shown).map(task => {
            const inspection = task.inspection_status && !["none", "not_required"].includes(String(task.inspection_status));
            const name = sentence(task.task_type || task.task || "Room care");
            const description = label(task.task).trim();
            return <article className="room-detail-row room-care-record" key={String(task.id)}>
              <div>
                <b>{name}</b>
                {description && description.toLowerCase() !== name.toLowerCase() && <small>{description}</small>}
                <small>{task.assigned_to ? label(task.assigned_to) : "Unassigned"}{task.priority ? " · " + label(task.priority) + " priority" : ""}</small>
                {!!task.deferred_reason && <small>Deferred · {label(task.deferred_reason)}</small>}
                {!!inspection && <small>Inspection {label(task.inspection_status)}{task.inspected_by_name ? " by " + label(task.inspected_by_name) : ""}</small>}
                {!!(task.started_at || task.completed_at) && <details>
                  <summary>Activity</summary>
                  {!!task.started_at && <small>Started · {when(task.started_at)}</small>}
                  {!!task.completed_at && <small>Completed · {when(task.completed_at)}{task.completed_by_name ? " by " + label(task.completed_by_name) : ""}</small>}
                </details>}
              </div>
              <StatusBadge status={String(task.status)} label={sentence(task.status)} />
            </article>;
          })}
          {detail.tasks.length > shown && <button className="room-detail-more" onClick={onShowMore}>Show more ({detail.tasks.length - shown} remaining)</button>}
        </section>}
    </div>
  );
}

function MaintenancePanel({ detail, shown, onShowMore, evidence }: { evidence: boolean; detail: RoomDetail; shown: number; onShowMore: () => void }) {
  const activeIssue = (order: RecordItem) => ["open", "assigned", "in_progress", "waiting_parts", "deferred"].includes(String(order.status));
  const active = detail.orders.filter(activeIssue);
  const resolved = detail.orders.filter((order) => !activeIssue(order));
  const orderRow = (order: RecordItem) => <div className="room-detail-row" key={String(order.id)}>
    <div>
      <Equipment className="rp-room" issue={label(order.issue)} category={label(order.category)} />
      <b>{label(order.issue)}</b>
      <small>{label(order.id)} · {label(order.category)} · {label(order.assigned_to)}</small>
      {order.diagnosis ? <small>Diagnosis: {label(order.diagnosis)}</small> : null}
      {order.resolution ? <small>Resolution: {label(order.resolution)}</small> : null}
      <small>Opened {when(order.created_at)}{order.resolved_at ? ` · resolved ${when(order.resolved_at)}` : order.completed_at ? ` · completed ${when(order.completed_at)}` : ""}</small>
      {evidence ? <RepairHistory orderId={String(order.id)} /> : (Array.isArray(order.events) && order.events.length > 0) && <div className="room-detail-events">
        {(order.events as unknown as RecordItem[]).map((event) => <small key={String(event.id)}>{when(event.created_at)} — {label(event.event_type)}{event.from_status || event.to_status ? ` (${label(event.from_status)} → ${label(event.to_status)})` : ""}{event.note ? ` · ${label(event.note)}` : ""}</small>)}
      </div>}
    </div>
    <div className="room-detail-row-side">
      <StatusBadge status={String(order.priority)} label={label(order.priority)} />
      <StatusBadge status={String(order.serviceability_impact)} label={label(order.serviceability_impact)} />
      <StatusBadge status={String(order.status)} label={label(order.status)} />
    </div>
  </div>;
  return (
    <div id="room-panel-maintenance" role="tabpanel" aria-labelledby="room-tab-maintenance">
      {detail.orders.length === 0 ? <div className="empty"><h3>No maintenance history</h3><p>No work orders have been raised for this room.</p></div> : <>
        <section className="room-detail-section">
          <h3>{active.length ? `Active issues (${active.length})` : "Active issues"}</h3>
          {active.length ? active.map(orderRow) : <p className="room-detail-note">No open work orders — this room has no outstanding maintenance.</p>}
        </section>
        {resolved.length > 0 && <section className="room-detail-section">
          <h3>Resolved history</h3>
          {resolved.slice(0, shown).map(orderRow)}
          {resolved.length > shown && <button className="room-detail-more" onClick={onShowMore}>Show more ({resolved.length - shown} remaining)</button>}
        </section>}
      </>}
    </div>
  );
}
