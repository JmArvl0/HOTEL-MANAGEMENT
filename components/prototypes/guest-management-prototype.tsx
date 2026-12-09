"use client";

// Layout and class names adapted from the archived pre-merge Guest Management
// workspace. This page uses local sample records and never calls hotel APIs.
import { useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, BedDouble, Bookmark, ContactRound, LayoutDashboard, Moon, Search, Sun, Users } from "lucide-react";
import { HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { sortTableRows, TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ALL_LOYALTY_TIERS, loyaltyTierOptions, matchesLoyaltyTier } from "@/lib/guest-loyalty";
import "./guest-management-prototype.css";

type StayStatus = "checked_in" | "confirmed" | "completed" | "cancelled";
type Guest = {
  id: string; name: string; email: string; phone: string; loyalty_tier: string;
  loyalty_points: number; preferences: string; special_requests: string;
  created_at: string; nationality: string; address: string;
};
type Stay = {
  id: string; confirmation_number: string; status: StayStatus; check_in: string;
  check_out: string; room_type: string; room_number: string; identity_status: string;
};
type GuestRow = {
  guest: Guest; inHouse: boolean; arrivingToday: boolean; currentRoom: string | null;
  nextRoom: string | null; nextArrival: string | null; lastCheckout: string | null;
  flags: string[]; stays: Stay[]; requestOptions: string[];
  service: { kind: string; text: string; status: string }[];
  financial: { billed: number; paid: number; outstanding: number };
};

const today = "2026-12-03";
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Manila" });
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const guestDate = (value: string | null) => value ? day.format(new Date(`${value}T12:00:00Z`)) : "—";
const statusLabel = (value: string) => value.replaceAll("_", " ");

const names = [
  ["Elena Cruz", "Gold", "checked_in", "608", "vip"],
  ["David Lim", "Silver", "confirmed", "405", ""],
  ["Mika Santos", "Member", "completed", "312", "accessibility"],
  ["Noah Reyes", "Member", "checked_in", "214", ""],
  ["Amara Tan", "Gold", "confirmed", "506", "vip"],
  ["Luis Mendoza", "Member", "completed", "307", ""],
  ["Isabel Flores", "Silver", "checked_in", "202", ""],
  ["Gabriel Chua", "Member", "confirmed", "401", ""],
  ["Sofia Bautista", "Gold", "completed", "508", "vip"],
  ["Rafael Ong", "Member", "completed", "308", ""],
  ["Nina Valdez", "Silver", "checked_in", "209", ""],
  ["Jasper Yu", "Member", "confirmed", "510", ""],
  ["Clara Ramos", "Member", "completed", "302", ""],
  ["Paolo Garcia", "Gold", "checked_in", "602", "vip"],
  ["Tessa Navarro", "Silver", "completed", "404", ""],
] as const;

const rows: GuestRow[] = names.map(([name, tier, status, room, flag], index) => {
  const id = `G-${String(index + 1).padStart(4, "0")}`;
  const inHouse = status === "checked_in";
  const arrivingToday = status === "confirmed" && index % 2 === 1;
  const checkIn = inHouse ? "2026-12-01" : arrivingToday ? today : status === "confirmed" ? "2026-12-08" : "2026-10-14";
  const checkOut = inHouse ? "2026-12-06" : arrivingToday ? "2026-12-05" : status === "confirmed" ? "2026-12-11" : "2026-10-17";
  const guest: Guest = {
    id, name, email: `${name.toLowerCase().replace(" ", ".")}@example.test`,
    phone: `+63 917 555 ${String(1000 + index).slice(-4)}`, loyalty_tier: tier,
    loyalty_points: tier === "Gold" ? 2450 + index * 40 : tier === "Silver" ? 980 + index * 35 : 320 + index * 20,
    preferences: index % 3 === 0 ? "Quiet room, away from the lift" : index % 3 === 1 ? "High floor when available" : "",
    special_requests: index === 0 ? "Extra pillows" : "",
    created_at: "2025-08-19", nationality: "Philippines", address: "Metro Manila, Philippines",
  };
  const stays: Stay[] = [{ id: `R-${id}`, confirmation_number: `HVN-${2481 - index}`, status,
    check_in: checkIn, check_out: checkOut, room_type: index % 3 === 0 ? "Premier King" : "Deluxe Room",
    room_number: room, identity_status: index % 4 === 0 ? "verified" : "unverified" }];
  if (index % 3 !== 2) stays.push({ id: `R-${id}-PREV`, confirmation_number: `HVN-${2081 - index}`,
    status: "completed", check_in: "2026-05-12", check_out: "2026-05-15", room_type: "Deluxe Room",
    room_number: String(300 + index), identity_status: "verified" });
  return {
    guest, inHouse, arrivingToday, currentRoom: inHouse ? room : null,
    nextRoom: status === "confirmed" ? room : null,
    nextArrival: status === "confirmed" ? checkIn : null,
    lastCheckout: status === "completed" ? checkOut : stays.length > 1 ? "2026-05-15" : null,
    flags: flag ? [flag] : [], stays,
    requestOptions: index % 2 === 0 ? ["Late checkout", "Airport transfer"] : [],
    service: index % 2 === 0 ? [{ kind: "Request", text: "Housekeeping · Extra towels", status: "completed" },
      { kind: "Transport", text: "Airport pickup · 3 Dec 2026", status: "confirmed" }] : [],
    financial: { billed: 18400 + index * 650, paid: 14400 + index * 650, outstanding: 4000 },
  };
});

const queues = [
  { value: "all", label: "All guests", matches: () => true },
  { value: "in_house", label: "In house", matches: (row: GuestRow) => row.inHouse },
  { value: "arriving", label: "Arriving today", matches: (row: GuestRow) => row.arrivingToday },
  { value: "vip", label: "VIP", matches: (row: GuestRow) => row.flags.includes("vip") },
];

function Avatar({ name }: { name: string }) {
  return <span className="guest-avatar" aria-hidden="true">{name.split(" ").slice(0, 2).map(part => part[0]).join("")}</span>;
}
function Loyalty({ tier }: { tier: string }) {
  return <span className="guest-loyalty" data-tier={tier.toLowerCase()}>{tier}</span>;
}
function Flags({ flags }: { flags: string[] }) {
  return <>{flags.map(flag => <span className="guest-flag" data-tone={flag === "accessibility" ? "confirmed" : undefined} key={flag}>{flag === "vip" ? "VIP" : "Accessibility"}</span>)}</>;
}
function StayState({ row }: { row: GuestRow }) {
  const status = row.inHouse ? "checked_in" : row.arrivingToday ? "pending" : row.nextArrival ? "scheduled" : "not_active";
  const label = row.inHouse ? "In house" : row.arrivingToday ? "Arriving today" : row.nextArrival ? "Upcoming" : "No active stay";
  const detail = row.currentRoom ? `Room ${row.currentRoom}` : row.nextRoom ? `Room ${row.nextRoom}` : row.nextArrival ? guestDate(row.nextArrival) : "";
  return <><StatusBadge status={status} label={label} showIcon={false} />{detail && <small>{detail}</small>}</>;
}

function Profile({ row, onBooking }: { row: GuestRow; onBooking: (reference: string) => void }) {
  const [tab, setTab] = useState<"Overview" | "Stays" | "Guest flags">("Overview");
  const id = useId();
  const tabs = ["Overview", "Stays", "Guest flags"] as const;
  const current = row.stays.find(stay => stay.status === "checked_in");
  const next = row.stays.find(stay => stay.status === "confirmed");
  const featured = current ?? next;
  const active = row.stays.filter(stay => stay.status === "checked_in" || stay.status === "confirmed");
  const past = row.stays.filter(stay => stay.status !== "checked_in" && stay.status !== "confirmed");
  const bookingButton = (stay: Stay) => <button type="button" className="btn btn-soft" onClick={() => onBooking(stay.confirmation_number)}>
    Open booking <ArrowUpRight size={14} aria-hidden="true" />
  </button>;
  const stayList = (stays: Stay[], showLink: boolean) => <ul className="guest-history-list">{stays.map(stay => <li key={stay.id}>
    <div className="guest-profile-line"><strong>{stay.confirmation_number}</strong><StatusBadge status={stay.status} label={statusLabel(stay.status)} showIcon={false} /></div>
    <p>{guestDate(stay.check_in)} – {guestDate(stay.check_out)} · {stay.room_type} · Room {stay.room_number}</p>
    {showLink && bookingButton(stay)}
  </li>)}</ul>;
  return <>
    <header className="guest-profile-header">
      <p className="guest-profile-label"><ContactRound size={16} aria-hidden="true" /> Guest profile</p>
      <div className="guest-profile-identity"><Avatar name={row.guest.name} /><div><h2 tabIndex={-1} data-guest-profile-title>{row.guest.name}</h2><p>{row.guest.id}</p></div></div>
      <div className="guest-profile-badges"><Loyalty tier={row.guest.loyalty_tier} /><Flags flags={row.flags} /></div>
    </header>
    <div className="guest-profile-content">
      <div className="guest-profile-tabs" role="tablist" aria-label="Guest profile sections" onKeyDown={event => {
        const index = tabs.indexOf(tab);
        const target = event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
        if (target < 0) return;
        event.preventDefault(); setTab(tabs[target]); event.currentTarget.querySelectorAll("button")[target]?.focus();
      }}>
        {tabs.map((section, index) => <button type="button" role="tab" key={section} id={`${id}-tab-${index}`}
          aria-selected={tab === section} aria-controls={`${id}-panel`} tabIndex={tab === section ? 0 : -1}
          onClick={() => setTab(section)}>{section}</button>)}
      </div>
      <div className="guest-profile-scroll" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tabs.indexOf(tab)}`} tabIndex={0}>
        {tab === "Overview" && <>
          <section className="guest-profile-stay">
            <div className="guest-profile-line"><h3><BedDouble size={16} aria-hidden="true" />{current ? "Current stay" : next ? "Next stay" : "Stay at a glance"}</h3>
              {featured && <StatusBadge status={featured.status} label={current ? "In house" : row.arrivingToday ? "Arriving today" : "Upcoming"} showIcon={false} />}</div>
            {featured ? <><strong>Room {featured.room_number}</strong><p>{featured.room_type} · {guestDate(featured.check_in)} – {guestDate(featured.check_out)}</p>
              <div className="guest-profile-line"><span>{featured.confirmation_number}</span>{bookingButton(featured)}</div></> : <p>No current or upcoming stay.</p>}
          </section>
          <section className="guest-profile-section"><h3><Bookmark size={16} aria-hidden="true" /> Saved preferences</h3>
            {row.guest.preferences && <p>{row.guest.preferences}</p>}
            {row.guest.special_requests && <p><strong>Special requests</strong> {row.guest.special_requests}</p>}
            {row.requestOptions.length > 0 && <ul className="guest-preference-list" aria-label="Requested across bookings">{row.requestOptions.map(option => <li key={option}>{option}</li>)}</ul>}
            {!row.guest.preferences && !row.guest.special_requests && !row.requestOptions.length && <p>No saved preferences on record.</p>}
          </section>
          <section className="guest-profile-section"><h3><ContactRound size={16} aria-hidden="true" /> Contact &amp; identity</h3><dl className="guest-profile-fields">
            <div><dt>Email</dt><dd>{row.guest.email}</dd></div><div><dt>Phone</dt><dd>{row.guest.phone}</dd></div>
            <div><dt>ID verification</dt><dd><StatusBadge status={featured?.identity_status ?? "unverified"} showIcon={false} /></dd></div>
            <div><dt>Loyalty points</dt><dd>{row.guest.loyalty_points.toLocaleString("en-PH")}</dd></div>
            <div><dt>Guest since</dt><dd>{guestDate(row.guest.created_at)}</dd></div>
            <div><dt>Nationality</dt><dd>{row.guest.nationality}</dd></div>
            <div><dt>Address</dt><dd>{row.guest.address}</dd></div>
          </dl></section>
          <section className="guest-profile-section"><h3>Financial summary</h3><dl className="guest-profile-fields">
            <div><dt>Total billed</dt><dd>{peso.format(row.financial.billed)}</dd></div>
            <div><dt>Total paid</dt><dd>{peso.format(row.financial.paid)}</dd></div>
            <div><dt>Outstanding balance</dt><dd>{peso.format(row.financial.outstanding)}</dd></div>
          </dl></section>
        </>}
        {tab === "Stays" && <>
          <section className="guest-profile-section"><h3>Stay history</h3><p>{current ? 1 : 0} current · {next ? 1 : 0} upcoming · {past.length} completed · 0 cancelled · 0 no-show</p></section>
          {active.length > 0 && <section className="guest-profile-section"><h3>Current &amp; upcoming stays</h3>{stayList(active, true)}</section>}
          {past.length > 0 && <section className="guest-profile-section"><h3>Past stays</h3>{stayList(past, false)}</section>}
          {row.service.length > 0 && <section className="guest-profile-section"><h3>Service history</h3><ul className="guest-history-list">{row.service.map(entry => <li key={entry.kind}>
            <div className="guest-profile-line"><strong>{entry.kind}</strong><StatusBadge status={entry.status} label={statusLabel(entry.status)} showIcon={false} /></div><p>{entry.text}</p>
          </li>)}</ul></section>}
        </>}
        {tab === "Guest flags" && <section className="guest-profile-section guest-prototype-flags" aria-label="Guest operational flags"><h3>Operational guest flags</h3>
          <p>Flags are visible only to authorized hotel staff. Restricted incident notes are shown to management only.</p>
          {row.flags.length ? <ul className="guest-history-list">{row.flags.map(flag => <li key={flag}>
            <strong>{flag === "vip" ? "VIP" : "Accessibility"}</strong>
            <p>{flag === "vip" ? "Offer the welcome amenity at check-in." : "Confirm the guest's preferred accessible room setup."}</p>
          </li>)}</ul> : <p>No active operational flags.</p>}
        </section>}
      </div>
    </div>
  </>;
}

export default function GuestManagementPrototype() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [search, setSearch] = useState("");
  const [queue, setQueue] = useState("all");
  const [tier, setTier] = useState(ALL_LOYALTY_TIERS);
  const [selectedId, setSelectedId] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const activeQueue = queues.find(item => item.value === queue) ?? queues[0];
  const tiers = loyaltyTierOptions(rows.map(row => row.guest));
  const filtered = useMemo(() => sortTableRows(rows.filter(row => {
    const term = search.trim().toLowerCase();
    const searchable = `${row.guest.name} ${row.guest.email} ${row.guest.phone} ${row.guest.id}`.toLowerCase();
    return activeQueue.matches(row) && matchesLoyaltyTier(row.guest, tier) && searchable.includes(term);
  }), row => row.guest.name), [activeQueue, search, tier]);
  const page = useTablePagination(filtered);
  const selected = page.rows.find(row => row.guest.id === selectedId) ?? page.rows[0];
  const activeFilters = Boolean(search.trim() || queue !== "all" || tier !== ALL_LOYALTY_TIERS);

  function selectProfile(row: GuestRow, button: HTMLButtonElement) {
    trigger.current = button; setSelectedId(row.guest.id); setProfileOpen(true);
    requestAnimationFrame(() => {
      workspace.current?.scrollIntoView({ block: "start" });
      workspace.current?.querySelector<HTMLElement>("[data-guest-profile-title]")?.focus({ preventScroll: true });
    });
  }
  function backToDirectory() {
    setProfileOpen(false);
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : workspace.current?.querySelector<HTMLInputElement>("input[type=search]"))?.focus());
  }
  return <div className={`guest-prototype-shell ${theme === "light" ? "theme-light" : "theme-dark"}`}>
    <aside className="guest-prototype-nav" aria-label="Prototype navigation">
      <div className="guest-prototype-brand"><span>H</span><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></div>
      <p>FRONT OFFICE</p>
      <div><LayoutDashboard size={17} aria-hidden="true" /> Dashboard</div>
      <div><BedDouble size={17} aria-hidden="true" /> Room Management</div>
      <div><Search size={17} aria-hidden="true" /> Reservations</div>
      <div className="is-active"><Users size={17} aria-hidden="true" /> Guest Management</div>
      <span className="guest-prototype-nav-note">Design review only</span>
    </aside>
    <main className="workspace">
      <header className="app-header guest-prototype-topbar"><div><span>Front Office</span><strong>Guest Management</strong></div>
        <button type="button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>
          {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </header>
      <div className="guest-prototype-banner" role="note"><strong>Prototype</strong> · Archived Guest Management design with sample data. No hotel records are connected.</div>
      {notice && <div className="guest-prototype-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Dismiss</button></div>}
      <div className="workspace-body">
        <div className="guest-management" ref={workspace}>
          <header className="guest-management-heading"><h1>Guest Management</h1><p>Find a guest and see what matters for their stay.</p></header>
          <div className="guest-management-grid" data-profile-open={profileOpen && Boolean(selected)}>
            <section className="guest-directory" aria-labelledby="guest-directory-heading">
              <header className="guest-directory-header"><div><h2 id="guest-directory-heading">Guest directory</h2><p>Select a guest to see their profile.</p></div><Users size={22} aria-hidden="true" /></header>
              <div className="guest-directory-filters"><HavenFilterBadges label="Guest quick filters" value={activeQueue.value}
                onChange={value => { setQueue(value); page.setPage(1); }} options={queues.map(item => ({ value: item.value, label: item.label, count: rows.filter(item.matches).length }))} />
                <div className="guest-directory-controls"><HavenSearchInput value={search} label="Search guests" placeholder="Name, email, phone or guest ID"
                  onValueChange={value => { setSearch(value); page.setPage(1); }} debounceMs={0} />
                  <HavenSelect value={tier} ariaLabel="Filter by loyalty tier" options={tiers} onChange={value => { setTier(value); page.setPage(1); }} /></div>
              </div>
              <div className="guest-directory-list"><table aria-label="Guests"><thead><tr><th scope="col">Guest</th><th scope="col" className="guest-tier-col">Loyalty</th>
                <th scope="col">Stay status</th><th scope="col" className="guest-last-col">Last checkout</th></tr></thead>
                <tbody>{page.rows.map(row => <tr key={row.guest.id} data-selected={row.guest.id === selected?.guest.id}
                  onClick={event => {
                    const button = event.currentTarget.querySelector<HTMLButtonElement>(".guest-directory-person");
                    if (button) selectProfile(row, button);
                  }}>
                  <td><button type="button" className="guest-directory-person" aria-current={row.guest.id === selected?.guest.id ? "true" : undefined}>
                    <Avatar name={row.guest.name} /><span>
                      <span className="guest-directory-name"><strong>{row.guest.name}</strong><Flags flags={row.flags} /></span>
                      <small className="guest-directory-email">{row.guest.email}</small><small className="guest-directory-id">{row.guest.id}</small>
                    </span></button></td>
                  <td className="guest-tier-col"><Loyalty tier={row.guest.loyalty_tier} /></td>
                  <td><StayState row={row} /></td><td className="guest-last-col">{guestDate(row.lastCheckout)}</td>
                </tr>)}</tbody></table>
                {page.total === 0 && <div className="guest-workspace-feedback guest-directory-empty"><h3>No guests match these filters</h3><p>Try another search or clear the filters.</p></div>}
              </div>
              <footer className="guest-directory-footer"><TablePagination {...page} onPageChange={page.setPage} noun="guests" allTotal={rows.length} />
                {activeFilters && <button type="button" className="btn btn-soft" onClick={() => { setSearch(""); setQueue("all"); setTier(ALL_LOYALTY_TIERS); page.setPage(1); }}>Clear filters</button>}
              </footer>
            </section>
            <aside className="guest-profile-rail" aria-label="Guest profile">
              <button type="button" className="btn btn-soft guest-back" onClick={backToDirectory}><ArrowLeft size={16} aria-hidden="true" /> Back to directory</button>
              {selected ? <Profile key={selected.guest.id} row={selected} onBooking={reference => setNotice(`${reference} is a sample booking. No hotel record was opened.`)} /> :
                <div className="guest-workspace-feedback guest-profile-empty"><ContactRound size={25} aria-hidden="true" /><h2>Guest profile</h2><p>Select a guest from the directory to view their profile.</p></div>}
            </aside>
          </div>
        </div>
      </div>
    </main>
  </div>;
}
