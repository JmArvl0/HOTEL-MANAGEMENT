"use client";

import { useId, useMemo, useState } from "react";
import { BedDouble, Bookmark, ContactRound, History, ChevronDown } from "lucide-react";
import GuestFlagsPanel from "@/components/manager/guest-flags-panel";
import GuestProfileEditor from "@/components/manager/guest-profile-editor";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { BookingReference } from "@/components/front-desk/booking-reference";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { hotelToday } from "@/lib/booking";
import { guestFlagBadges, guestStayContext } from "@/lib/guest-directory";
import { guestLoyaltyKey, NO_LOYALTY_TIER, NO_LOYALTY_TIER_LABEL } from "@/lib/guest-loyalty";
import { canEditGuestProfile, canViewReservationFinancials } from "@/lib/permissions";
import { requestLabel } from "@/lib/request-options";
import type { RecordItem, Role } from "@/lib/types";
import styles from "./staff-booking-dialog.module.css";
import "./guest-management.css";

export type GuestProfile = {
  guest: RecordItem;
  stays: RecordItem[];
  stayCounts: { current: number; upcoming: number; completed: number; cancelled: number; noShow: number };
  mergedAliases?: RecordItem[];
  partyHistory?: RecordItem[];
  requestOptions: string[];
  requests: RecordItem[];
  transportation: RecordItem[];
  assignments: RecordItem[];
  approvals: RecordItem[];
  financial: { billed: number; paid: number; outstanding: number } | null;
  financialVisible: boolean;
};

const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Manila" });
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export function guestDate(value: RecordItem[string]) {
  if (typeof value !== "string") return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : day.format(date);
}

export function GuestAvatar({ name }: { name: string }) {
  return <span className="guest-avatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</span>;
}

export function GuestLoyalty({ guest }: { guest: RecordItem }) {
  const tier = guestLoyaltyKey(guest);
  return <span className="guest-loyalty" data-tier={tier.toLowerCase()}>{tier === NO_LOYALTY_TIER ? NO_LOYALTY_TIER_LABEL : tier}</span>;
}

export function GuestFlagBadges({ flags }: { flags: string[] }) {
  return <>{guestFlagBadges.filter(flag => flags.includes(flag.type)).map(flag =>
    <span key={flag.type} className="guest-flag" data-tone={flag.status}>{flag.label}</span>
  )}</>;
}

const tabs = ["Overview", "Stays", "Requests", "Guest flags"] as const;
type ProfileTab = (typeof tabs)[number];
const openStay = (stay: RecordItem) => ["pending", "confirmed", "checked_in"].includes(String(stay.status));

const activityDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Manila", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

function serviceHistory(profile: GuestProfile, includeApprovals: boolean) {
  return [
    ...profile.requests.map(request => ({ id: request.id, status: request.status, at: request.created_at, kind: "Request", text: `${label(request.department)} · ${label(request.request)}` })),
    ...profile.transportation.map(trip => ({ id: trip.id, status: trip.status, at: trip.created_at, kind: "Transport", text: `${label(trip.service_type)} · ${guestDate(trip.pickup_date)}${trip.pickup_time ? ` ${label(trip.pickup_time)}` : ""}` })),
    ...profile.assignments.filter(entry => entry.released_at || entry.status !== "active").map(entry => ({ id: entry.id, status: entry.status, at: entry.released_at || entry.assigned_at, kind: "Room change", text: `${label(entry.reason || "Room assignment")} · ${guestDate(entry.check_in)} – ${guestDate(entry.check_out)}${entry.is_upgrade ? " · Upgrade" : ""}` })),
    ...(includeApprovals ? profile.approvals : []).map(request => ({ id: request.id, status: request.status, at: request.requested_at, kind: "Approval", text: `${label(request.request_type)} · ${label(request.reason)}` })),
  ].map(event => ({ ...event, time: Date.parse(String(event.at ?? "")) }))
    .sort((a, b) => (Number.isNaN(b.time) ? -Infinity : b.time) - (Number.isNaN(a.time) ? -Infinity : a.time));
}

function ServiceHistory({ profile, role, requestsOnly = false }: { profile: GuestProfile; role: Role; requestsOnly?: boolean }) {
  const [expanded, setExpanded] = useState(requestsOnly);
  const [limit, setLimit] = useState(8);
  const events = useMemo(() => {
    const entries = serviceHistory(profile, role === "manager" || role === "owner");
    return requestsOnly ? entries.filter(entry => entry.kind === "Request") : entries;
  }, [profile, role, requestsOnly]);
  if (!events.length) return requestsOnly ? <p>No service requests recorded.</p> : null;
  return <section className="guest-profile-section">
    {requestsOnly ? <h3>Service requests ({events.length})</h3> : <h3><button type="button" className="guest-history-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <History size={16} aria-hidden="true" /> Service history <span>{events.length}</span><ChevronDown size={16} aria-hidden="true" />
    </button></h3>}
    {expanded && <>
      <ol className="guest-history-list guest-timeline" aria-label="Recent activity">
        {events.slice(0, limit).map(entry => <li key={`${entry.kind}-${entry.id}`}>
          <div className="guest-profile-line"><strong>{entry.kind}</strong>
            <StatusBadge status={String(entry.status).toLowerCase()} label={label(entry.status)} showIcon={false} /></div>
          <p>{entry.text}</p>
          {Number.isFinite(entry.time) ? <time dateTime={new Date(entry.time).toISOString()}>{activityDate.format(entry.time)}</time> : <small>Date unavailable</small>}
        </li>)}
      </ol>
      {events.length > limit && <button type="button" className="btn btn-soft" onClick={() => setLimit(limit + 8)}>Show older activity</button>}
    </>}
  </section>;
}

function StayHistory({ profile, role, reservationButton }: {
  profile: GuestProfile;
  role: Role;
  reservationButton: (stay: RecordItem) => React.ReactNode;
}) {
  const { stays, stayCounts, partyHistory = [] } = profile;
  const [limit, setLimit] = useState(10);
  const current = stays.filter(stay => stay.status === "checked_in");
  const upcoming = stays.filter(stay => openStay(stay) && stay.status !== "checked_in")
    .sort((a, b) => String(a.check_in).localeCompare(String(b.check_in)));
  const past = stays.filter(stay => !openStay(stay)).sort((a, b) => String(b.check_in).localeCompare(String(a.check_in)));
  const stayList = (records: RecordItem[], showLink: boolean) => <ul className="guest-history-list">
    {records.map(stay => <li key={stay.id}>
      <div className="guest-profile-line"><strong>{stay.confirmation_number ?? stay.id}</strong>
        <StatusBadge status={String(stay.status)} label={label(stay.status)} showIcon={false} /></div>
      <p>{guestDate(stay.check_in)} – {guestDate(stay.check_out)} · {label(stay.room_type)}
        {stay.room_number ? ` · Room ${stay.room_number}` : ""}{stay.party_role ? ` · ${label(stay.party_role)}` : ""}
        {stay.guests ? ` · ${stay.guests} ${Number(stay.guests) === 1 ? "guest" : "guests"}` : ""}</p>
      {showLink && reservationButton(stay)}
    </li>)}
  </ul>;

  return <>
    <section className="guest-profile-section">
      <h3>Stay history</h3>
      <p>{stayCounts.completed} completed · {stayCounts.cancelled} cancelled · {stayCounts.noShow} no-show</p>
      {!stays.length && !partyHistory.length && <p>No reservations on record.</p>}
    </section>
    {current.length > 0 && <section className="guest-profile-section"><h3>Current stays ({stayCounts.current})</h3>{stayList(current, true)}</section>}
    {upcoming.length > 0 && <section className="guest-profile-section"><h3>Upcoming stays ({stayCounts.upcoming})</h3>{stayList(upcoming, true)}</section>}
    <ServiceHistory profile={profile} role={role} />
    {past.length > 0 && <section className="guest-profile-section"><h3>Past stays ({past.length})</h3>{stayList(past.slice(0, limit), false)}
      {past.length > limit && <button type="button" className="btn btn-soft" onClick={() => setLimit(limit + 10)}>Show older stays</button>}
    </section>}
    {partyHistory.length > 0 && <section className="guest-profile-section"><h3>Accompanying stays</h3>
      <p>Accompanying stays have separate booking ownership and financial responsibility.</p>{stayList(partyHistory, true)}</section>}
  </>;
}

export function GuestProfileDetails({ directory = false, profile, role, today, onViewReservation, onFlagsChanged, onProfileSaved }: {
  profile: GuestProfile;
  role: Role;
  today: string;
  onViewReservation: (id: string) => void;
  directory?: boolean;
  onFlagsChanged?: () => void;
  onProfileSaved?: () => void;
}) {
  const [tab, setTab] = useState<ProfileTab>("Overview");
  const id = useId();
  const { guest, stays, mergedAliases = [], financial } = profile;
  const { current, next } = useMemo(() => guestStayContext(stays, today), [stays, today]);
  const featured = current ?? next;
  const arrivingToday = String(next?.check_in).slice(0, 10) === today;
  const identity = (featured ?? stays.find(stay => stay.identity_status))?.identity_status ?? "unverified";
  const sections = tabs.filter(section => {
    if (section === "Guest flags") return canEditGuestProfile(role);
    return section !== "Requests" || directory;
  });
  const reservationButton = (stay: RecordItem, primary = false) => <button type="button" className={primary ? "btn guest-open-booking" : "btn btn-soft"}
    aria-label={`Open booking ${stay.confirmation_number ?? stay.id}`} onClick={() => onViewReservation(stay.id)}>
    Open booking
  </button>;
  return <div className="guest-profile-content">
    <div className="guest-profile-tabs" role="tablist" aria-label="Guest profile sections"
      onKeyDown={event => {
        const currentIndex = sections.indexOf(tab);
        const keys: Record<string, number> = { ArrowLeft: (currentIndex + sections.length - 1) % sections.length,
          ArrowRight: (currentIndex + 1) % sections.length, Home: 0, End: sections.length - 1 };
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        const index = keys[event.key];
        setTab(sections[index]);
        event.currentTarget.querySelectorAll("button")[index]?.focus();
      }}>
      {sections.map((section, index) => <button type="button" role="tab" key={section} id={`${id}-tab-${index}`}
        aria-selected={tab === section} aria-controls={`${id}-panel`} tabIndex={tab === section ? 0 : -1}
        onClick={() => setTab(section)}>{section}</button>)}
    </div>
    <div key={tab} className="guest-profile-scroll" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${sections.indexOf(tab)}`} tabIndex={0}>
      {tab === "Overview" && <>
        <section className="guest-profile-stay">
          <div className="guest-profile-line">
            <h3><BedDouble size={16} aria-hidden="true" />{current ? "Current stay" : next ? "Next stay" : "Stay at a glance"}</h3>
            {featured && <StatusBadge status={current ? "checked_in" : arrivingToday ? "pending" : "scheduled"}
              label={current ? "In house" : arrivingToday ? "Arriving today" : "Upcoming"} showIcon={false} />}
          </div>
          {featured ? <>
            <div className="guest-stay-room"><strong>{featured.room_number ? `Room ${featured.room_number}` : "Room unassigned"}</strong>
              <span>{label(featured.room_type)}</span></div>
            <dl className="guest-profile-fields">
              <div><dt>Check-in</dt><dd>{guestDate(featured.check_in)}</dd></div>
              <div><dt>Check-out</dt><dd>{guestDate(featured.check_out)}</dd></div>
            </dl>
            <div className="guest-profile-line guest-stay-action">
              <BookingReference code={String(featured.confirmation_number ?? featured.id)} />{reservationButton(featured, true)}
            </div>
          </> : <p>No current or upcoming stay.</p>}
        </section>
        <section className="guest-profile-section">
          <div className="guest-profile-line">
            <h3><ContactRound size={16} aria-hidden="true" /> Contact &amp; identity</h3>
            {canEditGuestProfile(role) && <GuestProfileEditor key={String(guest.id)} guest={guest} onSaved={() => onProfileSaved?.()} />}
          </div>
          <dl className="guest-profile-fields">
            <div><dt>Email</dt><dd>{guest.email || "Not provided"}</dd></div>
            <div><dt>Phone</dt><dd>{guest.phone || "Not provided"}</dd></div>
            <div><dt>ID verification</dt><dd><StatusBadge status={String(identity)} showIcon={false} /></dd></div>
            <div><dt>Loyalty points</dt><dd>{Number(guest.loyalty_points ?? 0).toLocaleString("en-PH")}</dd></div>
            {guest.created_at && <div><dt>Guest since</dt><dd>{guestDate(guest.created_at)}</dd></div>}
            {guest.nationality && <div><dt>Nationality</dt><dd>{guest.nationality}</dd></div>}
            {guest.address && <div className="guest-profile-address"><dt>Address</dt><dd>{guest.address}</dd></div>}
          </dl>
        </section>
        <section className="guest-profile-section">
          <h3><Bookmark size={16} aria-hidden="true" /> Saved preferences</h3>
          {guest.preferences && <p>{label(guest.preferences)}</p>}
          {guest.special_requests && <p><strong>Special requests</strong> {label(guest.special_requests)}</p>}
          {profile.requestOptions.length > 0 && <ul className="guest-preference-list" aria-label="Requested across bookings">
            {profile.requestOptions.map(option => <li key={option}>{requestLabel(option)}</li>)}
          </ul>}
          {!guest.preferences && !guest.special_requests && !profile.requestOptions.length && <p>No saved preferences on record.</p>}
        </section>
        {mergedAliases.length > 0 && <section className="guest-profile-section">
          <h3>Historical search aliases</h3><p>These identifiers help locate earlier records. They do not transfer account access or booking ownership.</p>
          <dl className="guest-profile-fields">{mergedAliases.map((alias, index) => <div key={`${alias.id}-${index}`}><dt>{label(alias.type)}</dt><dd>{label(alias.value)}</dd></div>)}</dl>
        </section>}
        {canViewReservationFinancials(role) && profile.financialVisible && financial && <section className="guest-profile-section">
          <h3>Financial summary</h3><p>Across all stays booked by this guest.</p>
          <dl className="guest-profile-fields"><div><dt>Total billed</dt><dd>{peso.format(financial.billed)}</dd></div>
            <div><dt>Total paid</dt><dd>{peso.format(financial.paid)}</dd></div>
            <div><dt>Outstanding balance</dt><dd>{peso.format(financial.outstanding)}</dd></div></dl>
        </section>}
      </>}
      {tab === "Stays" && <StayHistory profile={profile} role={role} reservationButton={reservationButton} />}
      {tab === "Requests" && <ServiceHistory profile={profile} role={role} requestsOnly />}
      {tab === "Guest flags" && <GuestFlagsPanel guestId={guest.id} role={role} onChanged={onFlagsChanged} />}
    </div>
  </div>;
}

export function GuestProfileModal({ profile, role, close, onViewReservation, refresh }: {
  profile: GuestProfile; role: Role; close: () => void; refresh: () => void; onViewReservation: (id: string) => void;
}) {
  return <DeskSheet busy={false} onClose={close} title={label(profile.guest.name)} className={`${styles.dialog} guest-record-dialog`}
    titleSuffix={<GuestLoyalty guest={profile.guest} />}
    description={`Guest profile · ${profile.guest.id}`}
    footer={<button className="btn btn-soft" onClick={close}>Close</button>}>
    <GuestProfileDetails key={profile.guest.id} profile={profile} role={role} today={hotelToday()} onViewReservation={onViewReservation} onProfileSaved={refresh} onFlagsChanged={refresh} />
  </DeskSheet>;
}
