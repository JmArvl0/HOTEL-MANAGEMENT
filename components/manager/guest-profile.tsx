"use client";

import { useId, useMemo, useState } from "react";
import { ArrowUpRight, BedDouble, BellRing, Bookmark, CalendarDays, ContactRound, Flag, History, ChevronDown, LogIn, LogOut, Moon, UserRound, UsersRound, Wallet } from "lucide-react";
import GuestFlagsPanel from "@/components/manager/guest-flags-panel";
import GuestProfileEditor from "@/components/manager/guest-profile-editor";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { BookingReference } from "@/components/front-desk/booking-reference";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { deskTime } from "@/lib/haven-today";
import { calculateNights, hotelToday } from "@/lib/booking";
import { guestFlagBadges, guestStayContext } from "@/lib/guest-directory";
import { guestLoyaltyKey, NO_LOYALTY_TIER, NO_LOYALTY_TIER_LABEL } from "@/lib/guest-loyalty";
import { canAccess, canEditGuestProfile, canViewReservationFinancials } from "@/lib/permissions";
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

export function GuestAvatar({ guestId }: { guestId: string }) {
  return <span className="guest-avatar" aria-hidden="true"><ProfilePhoto guestId={guestId} /></span>;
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

function HotelSketch(){
 const windows=Array.from({length:9},(_,i)=>i)
 return <svg className="guest-hotel-art" viewBox="0 0 340 208" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round">
 <path opacity=".45" d="M4 205h336M20 201h300M154 50a63 63 0 1 1 105 69M156 60a68 68 0 1 1 108 62"/>
 <g strokeWidth="1.1">{[0,1].map(i=><g key={i} transform={i?'translate(342) scale(-1 1)':''}>
 <path d="M0 118h27V98h10v-5h60v-8h30v116H0m21-83h76V94m-65 7h60m-60 4h60M4 125h92M3 129h93m-1-40h28m-28 8h28M32 109h60"/>
 {Array.from({length:5},(_,k)=><g key={k} transform={'translate('+(k*15+22)+' 0)'}><path d="M1 201v-22a5 5 0 0 1 10 0v22m-5-25v24M1 135h10v27H1zM6 135v27M2 145h9"/><path d="M0 167h13M2 170h9"/></g>)}
 <path d="M100 201V78h24V50h9v-7h8v-7h14v165m-48-107v107m9-107v107m13-143v143m7-151v151m10-157v157M124 86h-22M100 191h55M100 195h55"/>
 <path d="M139 35V25m-2 0h4m-9 18h14M100 77v-7h24m-17 0v-5h17"/>
 </g>)}</g>
 <path d="M151 151V27h8V17h7V8h10v9h7v10h8v124m-37-118h34m-28-11h22m-28 120h34m-17-135v-8"/>
 {windows.slice(0,7).map(k=><path key={k} transform={'translate(0 '+(k*14)+')'} d="M157 39h5v10h-5zM168 39h6v10h-6zM180 39h5v10h-5z"/>)}
 <path d="M138 201v-46l33-11 33 11v46m-64-42 31-10 31 10m-54 42v-19a23 23 0 0 1 46 0v19m-41 0v-19a18 18 0 0 1 36 0v19m-36-19h36m-23 0v19m10-19v19m-5-37v18m-14-11 14 11 14-11"/>
 <g strokeWidth="1.5">{[0,1].map(i=><g key={i} transform={i?'translate(339 25) scale(-.83 .87)':''}>
 <path d="M47 200Q73 145 61 66Q36 57 9 90q9-33 50-29Q30 41 1 60q16-29 58-3Q46 29 26 7q33 14 39 47 8-39 38-42L69 55q19-21 47-10L69 61q24-4 34 28Q81 71 68 68l4 38q-1 60-16 94M59 63Q32 77 35 113l26-45"/>
 </g>)}</g>
 </svg>
}

const tabIcons = { Overview: UserRound, Stays: CalendarDays, Requests: BellRing, "Guest flags": Flag };
export function arrivalTime(value: unknown) {
  return typeof value === "string" && /^\d{2}:\d{2}/.test(value) ? deskTime(value) : String(value ?? "");
}

function GuestKeycard({ guest, stay, today, flags, role, onViewRoom, onSaved }: {
  guest: RecordItem; stay?: RecordItem; today: string; flags: string[]; role: Role;
  onViewRoom?: (room: RecordItem) => void; onSaved: () => void;
}) {
  const current = stay?.status === "checked_in";
  const departing = current && !!stay.check_out && String(stay.check_out) <= today;
  const Stage = departing ? LogOut : current ? BedDouble : stay ? LogIn : UserRound;
  const nights = calculateNights(String(stay?.check_in), String(stay?.check_out));
  const room = <><BedDouble size={17} aria-hidden="true" />{stay?.room_number ? `Room ${stay.room_number}` : "Room unassigned"}
    {stay?.room_type && " · " + label(stay.room_type)}</>;
  return <header className="guest-keycard">
    <HotelSketch />
    <div className="guest-keycard-top">
      <Stage size={16} aria-hidden="true" />
      {departing ? "Departure due" : current ? "In house" : stay?.check_in === today ? "Arriving today" : stay ? "Upcoming" : "No active stay"}
      <GuestFlagBadges flags={flags} /><GuestLoyalty guest={guest} />
    </div>
    <h2 tabIndex={-1} data-guest-profile-title><ProfilePhoto guestId={guest.id} size={42} /><span>{guest.name || "Unnamed guest"}</span></h2>
    {stay && <>
      {onViewRoom && canAccess(role, "rooms") && stay.room_id && stay.room_number ?
        <button type="button" className="guest-room-link" onClick={() => onViewRoom({ id: String(stay.room_id), number: stay.room_number, type: stay.room_type })}>
          {room}<ArrowUpRight size={16} aria-hidden="true" />
        </button> : <span className="guest-room-link">{room}</span>}
      <div className="guest-keycard-dates">
        <span><CalendarDays size={16} aria-hidden="true" />{guestDate(stay.check_in)} – {guestDate(stay.check_out)}</span>
        {nights > 0 && <span><Moon size={15} aria-hidden="true" />{nights} {nights === 1 ? "night" : "nights"}</span>}
        {Number(stay.guests) > 0 && <span><UsersRound size={16} aria-hidden="true" />{stay.guests} {Number(stay.guests) === 1 ? "guest" : "guests"}</span>}
      </div>
    </>}
    {canEditGuestProfile(role) && <GuestProfileEditor key={guest.id} guest={guest} onSaved={onSaved} />}
  </header>;
}

export function GuestProfileDetails({ flags = [], onViewRoom, profile, role, today, onViewReservation, onFlagsChanged, onProfileSaved }: {
  profile: GuestProfile;
  role: Role;
  today: string;
  onViewReservation: (id: string) => void;
  flags?: string[];
  onViewRoom?: (room: RecordItem) => void;
  onFlagsChanged?: () => void;
  onProfileSaved?: () => void;
}) {
  const [tab, setTab] = useState<ProfileTab>("Overview");
  const id = useId();
  const { guest, stays, mergedAliases = [], financial } = profile;
  const { current, next } = useMemo(() => guestStayContext(stays, today), [stays, today]);
  const featured = current ?? next;
  const requests = featured ? profile.requests.filter(request => request.reservation_id === featured.id) : [];
  const identity = (featured ?? stays.find(stay => stay.identity_status))?.identity_status ?? "unverified";
  const sections = tabs.filter(section => section !== "Guest flags" || canEditGuestProfile(role));
  const reservationButton = (stay: RecordItem, primary = false) => <button type="button" className={primary ? "btn guest-open-booking" : "btn btn-soft"}
    aria-label={`Open booking ${stay.confirmation_number ?? stay.id}`} onClick={() => onViewReservation(stay.id)}>
    Open booking
  </button>;
  return <div className="guest-profile-content">
    <GuestKeycard guest={guest} stay={featured} flags={flags} today={today} role={role}
      onViewRoom={onViewRoom} onSaved={() => onProfileSaved?.()} />
    <SlidingRail active={tab} role="tablist" aria-label="Guest profile sections">
      {sections.map((section, index) => {
        const Icon = tabIcons[section];
        return <button type="button" role="tab" key={section} id={`${id}-tab-${index}`}
        aria-selected={tab === section} aria-controls={`${id}-panel`} tabIndex={tab === section ? 0 : -1}
        aria-label={section} onClick={() => setTab(section)}>
          <Icon size={16} aria-hidden="true" />
          {section === "Guest flags" ? <span><span className="guest-tab-context">Guest </span>Flags</span> : section}
        </button>;
      })}
    </SlidingRail>
    <div key={tab} className="guest-profile-scroll" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${sections.indexOf(tab)}`} tabIndex={0}>
      {tab === "Overview" && <>
        {featured ? <section className="guest-plan">
          <div className="guest-profile-line guest-stay-action">
            <h3>Stay plan</h3>
            <BookingReference code={String(featured.confirmation_number ?? featured.id)} />
          </div>
          <ol>
            <li>
              <span>{current && featured.checked_in_at ? guestDate(featured.checked_in_at) :
                arrivalTime(featured.expected_arrival) || guestDate(featured.check_in)}</span>
              <LogIn size={17} aria-hidden="true" />
              <div><strong>{current ? "Checked in" : "Check-in"}</strong>
                <small>{!current && !featured.room_number ? "Room assignment needed" : label(featured.status)}</small></div>
              {reservationButton(featured, true)}
            </li>
            {requests.length > 0 && <li>
              <span>This stay</span><BellRing size={17} aria-hidden="true" />
              <div><strong>{label(requests[0].request)}</strong><small>{label(requests[0].status)}</small></div>
              <button className="btn btn-soft" type="button" onClick={() => {
                setTab("Requests");
                document.getElementById(id + "-tab-" + sections.indexOf("Requests"))?.focus();
              }}>Requests ({requests.length})</button>
            </li>}
            <li>
              <span>{guestDate(featured.check_out)}</span><LogOut size={17} aria-hidden="true" />
              <div><strong>Check-out</strong>{current && featured.check_out && String(featured.check_out) <= today && <small>Departure due</small>}</div>
            </li>
          </ol>
        </section> : <p>No current or upcoming stay.</p>}
        <details className="guest-fold">
          <summary><ContactRound size={18} aria-hidden="true" /> Contact &amp; identity <ChevronDown size={17} aria-hidden="true" /></summary>
          <dl className="guest-profile-fields">
            <div><dt>Guest ID</dt><dd>{guest.id}</dd></div>
            <div><dt>Email</dt><dd>{guest.email || "Not provided"}</dd></div>
            <div><dt>Phone</dt><dd>{guest.phone || "Not provided"}</dd></div>
            <div><dt>ID verification</dt><dd><StatusBadge status={String(identity)} showIcon={false} /></dd></div>
            <div><dt>Loyalty points</dt><dd>{Number(guest.loyalty_points ?? 0).toLocaleString("en-PH")}</dd></div>
            {guest.created_at && <div><dt>Guest since</dt><dd>{guestDate(guest.created_at)}</dd></div>}
            {guest.nationality && <div><dt>Nationality</dt><dd>{guest.nationality}</dd></div>}
            {guest.address && <div className="guest-profile-address"><dt>Address</dt><dd>{guest.address}</dd></div>}
          </dl>
        </details>
        <details className="guest-fold">
          <summary><Bookmark size={18} aria-hidden="true" /> Saved preferences <ChevronDown size={17} aria-hidden="true" /></summary>
          {guest.preferences && <p>{label(guest.preferences)}</p>}
          {guest.special_requests && <p><strong>Special requests</strong> {label(guest.special_requests)}</p>}
          {profile.requestOptions.length > 0 && <ul className="guest-preference-list" aria-label="Requested across bookings">
            {profile.requestOptions.map(option => <li key={option}>{requestLabel(option)}</li>)}
          </ul>}
          {!guest.preferences && !guest.special_requests && !profile.requestOptions.length && <p>No saved preferences on record.</p>}
        </details>
        {mergedAliases.length > 0 && <section className="guest-profile-section">
          <h3>Historical search aliases</h3><p>These identifiers help locate earlier records. They do not transfer account access or booking ownership.</p>
          <dl className="guest-profile-fields">{mergedAliases.map((alias, index) => <div key={`${alias.id}-${index}`}><dt>{label(alias.type)}</dt><dd>{label(alias.value)}</dd></div>)}</dl>
        </section>}
        {canViewReservationFinancials(role) && profile.financialVisible && financial && <details className="guest-fold">
          <summary><Wallet size={18} aria-hidden="true" /> Financial summary <ChevronDown size={17} aria-hidden="true" /></summary><p>Across all stays booked by this guest.</p>
          <dl className="guest-profile-fields"><div><dt>Total billed</dt><dd>{peso.format(financial.billed)}</dd></div>
            <div><dt>Total paid</dt><dd>{peso.format(financial.paid)}</dd></div>
            <div><dt>Outstanding balance</dt><dd>{peso.format(financial.outstanding)}</dd></div></dl>
        </details>}
      </>}
      {tab === "Stays" && <StayHistory profile={profile} role={role} reservationButton={reservationButton} />}
      {tab === "Requests" && <ServiceHistory profile={profile} role={role} requestsOnly />}
      {tab === "Guest flags" && canEditGuestProfile(role) && <GuestFlagsPanel key={guest.id + role}
        guestId={guest.id} guestName={String(guest.name || "Unnamed guest")} role={role} onChanged={onFlagsChanged}
        stays={stays} featuredId={featured?.id} onViewReservation={onViewReservation} />}
    </div>
  </div>;
}

export function GuestProfileModal({ profile, role, close, onViewReservation, onViewRoom, refresh }: {
  onViewRoom?: (room: RecordItem) => void;
  profile: GuestProfile; role: Role; close: () => void; refresh: () => void; onViewReservation: (id: string) => void;
}) {
  return <DeskSheet busy={false} onClose={close} title="Guest profile" className={`${styles.dialog} guest-record-dialog`}
    footer={<button className="btn btn-soft" onClick={close}>Close</button>}>
    <GuestProfileDetails key={profile.guest.id} profile={profile} role={role} today={hotelToday()} onViewRoom={onViewRoom} onViewReservation={onViewReservation} onProfileSaved={refresh} onFlagsChanged={refresh} />
  </DeskSheet>;
}
