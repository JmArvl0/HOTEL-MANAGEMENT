"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, AlertCircle, BedDouble, CalendarClock, ContactRound, History, LogIn, LogOut, Plus, Star, UsersRound } from "lucide-react";
import "./staff-inbox.css";
import { arrivalTime, GuestAvatar, GuestFlagBadges, GuestLoyalty, GuestProfileDetails, guestDate, type GuestProfile } from "./guest-profile";
import { useHotelResource } from "./hotel-operations-client";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import { HavenSearchInput, HavenSkeletonList } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { sortTableRows, TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ALL_LOYALTY_TIERS, loyaltyTierOptions, matchesLoyaltyTier } from "@/lib/guest-loyalty";
import type { GuestDirectory, GuestDirectoryRow } from "@/lib/guest-directory";
import type { Role } from "@/lib/types";

const allGuests = { value: "all", label: "All guests", icon: UsersRound, matches: () => true } as const;
const queues = [
  allGuests,
  { value: "in_house", label: "In house", icon: BedDouble, matches: (row: GuestDirectoryRow) => row.inHouse },
  { value: "arriving", label: "Arriving today", icon: CalendarClock, matches: (row: GuestDirectoryRow) => row.arrivingToday },
  { value: "vip", label: "VIP guests", icon: Star, matches: (row: GuestDirectoryRow) => row.flags.includes("vip") },
  { value: "attention", label: "Attention", icon: AlertCircle, matches: (row: GuestDirectoryRow) => row.flags.some(flag => flag !== "vip") || row.arrivingToday && !row.nextRoom || row.inHouse && !row.currentRoom },
] as const;
const emptyRows: GuestDirectoryRow[] = [];

// Search both local and international PH prefixes, including partial input.
function phoneDigits(value: string) {
  return value.replace(/\D/g, "").replace(/^(?:0|(?:00)?63)(?=9)/, "");
}

function stayStatus(row: GuestDirectoryRow, today: string) {
  const room = (number: string | null) => number ? "Room " + number : "Room unassigned";
  if (row.inHouse && row.currentCheckout && row.currentCheckout <= today) return { order: 1, icon: LogOut, label: "Departure due", detail: room(row.currentRoom) };
  if (row.inHouse) return { order: 2, icon: BedDouble, label: "In house", detail: room(row.currentRoom) };
  if (row.arrivingToday) return { order: 0, icon: LogIn, label: "Arriving today", detail: room(row.nextRoom) };
  if (row.nextArrival) return { order: 3, icon: CalendarClock, label: "Upcoming", detail: guestDate(row.nextArrival) };
  return { order: 4, icon: History, label: "No active stay", detail: "" };
}

function ProfileRecord({ row, role, today, outsideResults, onViewRoom, onViewReservation, onFlagsChanged }: {
  row: GuestDirectoryRow;
  role: Role;
  today: string;
  outsideResults: boolean;
  onViewRoom?: (room: GuestDirectoryRow["guest"]) => void;
  onViewReservation: (id: string) => void;
  onFlagsChanged: () => void;
}) {
  const { data, loading, error, refresh } = useHotelResource<GuestProfile>(`/api/staff/guests/${encodeURIComponent(row.guest.id)}`);
  const guest = data?.guest ?? row.guest;
  const name = String(guest.name || "Unnamed guest");
  return <>
    {!data && <h2 className="guest-workspace-feedback" tabIndex={-1} data-guest-profile-title>{name}</h2>}
    {outsideResults && <p className="guest-profile-pinned" role="status">Selected guest is outside this page of results.</p>}
    {loading && !data && <div className="guest-workspace-feedback"><HavenSkeletonList lines={3} /></div>}
    {error && <div className="guest-workspace-feedback" role="alert"><p>{error}</p>
      <button type="button" className="btn btn-soft" onClick={() => void refresh()}>Retry profile</button>
    </div>}
    {data && <GuestProfileDetails flags={row.flags} onViewRoom={onViewRoom} profile={data} role={role} today={today} onViewReservation={onViewReservation} onFlagsChanged={onFlagsChanged}
      onProfileSaved={() => { void refresh(); onFlagsChanged(); }} />}
  </>;
}

export default function GuestManagementWorkspace({ role, search, setSearch, onViewRoom, onNewReservation, onViewReservation }: {
  onNewReservation?: () => void;
  role: Role;
  search: string;
  setSearch: (search: string) => void;
  onViewRoom?: (room: GuestDirectoryRow["guest"]) => void;
  onViewReservation: (id: string) => void;
}) {
  const { data, loading, error, refresh } = useHotelResource<GuestDirectory>("/api/staff/guests");
  const [queue, setQueue] = useState("all");
  const [tier, setTier] = useState(ALL_LOYALTY_TIERS);
  const [selectedId, setSelectedId] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useVisibleRefresh(refresh);

  const rows = data?.rows ?? emptyRows;
  const options = useMemo(() => queues.filter(item => item.value !== "vip" || data?.flagsAvailable), [data?.flagsAvailable]);
  const activeQueue = options.find(item => item.value === queue) ?? allGuests;
  const tiers = useMemo(() => loyaltyTierOptions(rows.map(row => row.guest)), [rows]);
  const activeTier = tiers.some(option => option.value === tier) ? tier : ALL_LOYALTY_TIERS;
  const index = useMemo(() => sortTableRows(rows, row => String(row.guest.name ?? row.guest.id)).map(row => {
    const { name, email, phone, id, merge_alias_search } = row.guest;
    return {
      row,
      text: [name, email, phone, id, merge_alias_search, row.currentRoom, row.nextRoom].join(" ").toLowerCase(),
      digits: phoneDigits(String(phone ?? "")),
    };
  }), [rows]);
  const matching = useMemo(() => {
    const query = search.trim().toLowerCase();
    const digits = /^\+?[\d\s().-]+$/.test(query) ? phoneDigits(query) : "";
    return index.filter(item => matchesLoyaltyTier(item.row.guest, activeTier) &&
      (item.text.includes(query) || (digits && item.digits.includes(digits)))).map(item => item.row);
  }, [index, search, activeTier]);
  const cards = useMemo(() => options.map(({ matches, ...card }) => ({
    ...card, total: matching.filter(matches).length,
  })), [matching, options]);
  const filtered = useMemo(() => matching.filter(activeQueue.matches).sort((a,b) => {
    const today = data?.today ?? "";
    const order = stayStatus(a, today).order - stayStatus(b, today).order;
    if (!order && !a.inHouse && a.arrivingToday) return (a.arrivalTime || "99:99").localeCompare(b.arrivalTime || "99:99");
    return order || (a.currentCheckout ?? a.nextArrival ?? "").localeCompare(b.currentCheckout ?? b.nextArrival ?? "");
  }), [matching, activeQueue, data?.today]);
  const page = useTablePagination(filtered, 10);
  const selected = useMemo(() => rows.find(row => row.guest.id === selectedId), [rows, selectedId]);
  const firstId = page.rows[0]?.guest.id;
  // Only the split view needs an initial record. Keep that identity stable
  // during searches, pagination and polling, even while editing the profile.
  useEffect(() => {
    const host = workspace.current;
    if (selectedId || !firstId || !host || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (backButton.current && getComputedStyle(backButton.current).display === "none") {
        setSelectedId(current => current || firstId);
      }
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [firstId, selectedId]);
  const activeFilters = search.trim() || activeTier !== ALL_LOYALTY_TIERS || activeQueue.value !== "all";

  function selectProfile(id: string, button: HTMLButtonElement | null) {
    trigger.current = button;
    setSelectedId(id);
    requestAnimationFrame(() => {
      if (!backButton.current?.getClientRects().length) return;
      workspace.current?.scrollIntoView({ block: "start" });
      backButton.current.focus({ preventScroll: true });
    });
  }

  function backToDirectory() {
    setSelectedId("");
    requestAnimationFrame(() => {
      const target = trigger.current?.isConnected ? trigger.current : workspace.current?.querySelector<HTMLInputElement>("input[type=search]");
      target?.focus();
    });
  }

  function changeQueue(value: string) {
    setQueue(value);
    page.setPage(1);
  }

  return <div className="guest-management si-workspace" ref={workspace} data-profile-open={Boolean(selected)}>
    <header className="si-title">
      <h1>Guest Management</h1>
      {onNewReservation && <button className="btn btn-accent" type="button" onClick={onNewReservation}><Plus size={17} aria-hidden="true" /> New booking</button>}
    </header>
    <div className="guest-management-grid">
      <section className="guest-directory" aria-label="Guest directory">
        <div className="guest-find">
          <HavenSearchInput value={search} label="Search guests" placeholder="Name, room, email or phone"
            onValueChange={value => { setSearch(value); page.setPage(1); }} debounceMs={120} />
          <div className="guest-find-filters">
            <HavenSelect value={activeTier} ariaLabel="Filter by loyalty tier" options={tiers}
              onChange={value => { setTier(value); page.setPage(1); }} />
            <span aria-live="polite">{filtered.length} of {rows.length} guests</span>
            {activeFilters && <button type="button" className="si-link" onClick={() => {
              setSearch(""); setTier(ALL_LOYALTY_TIERS); changeQueue("all");
            }}>Clear filters</button>}
          </div>
          {data && <div className="guest-queues" role="group" aria-label="Guest quick filters">
            {cards.map(({ value, label, icon: Icon, total }) => <button key={value} type="button"
              aria-label={label + " " + total} aria-pressed={activeQueue.value === value} onClick={() => changeQueue(value === activeQueue.value ? "all" : value)}>
              <Icon size={15} aria-hidden="true" />{value === "vip" ? "VIP" : value === "all" ? "All" : label} <b>{total}</b>
            </button>)}
          </div>}
        </div>
        {error && <div className="guest-workspace-feedback" role="alert"><p>{data ? "Could not refresh the directory. Showing the last loaded results." : error}</p>
          <button type="button" className="btn btn-soft" onClick={() => void refresh()}>Retry directory</button>
        </div>}
        {loading && !data && <div className="guest-workspace-feedback"><HavenSkeletonList lines={5} /></div>}
        {data && <div className="guest-register" onKeyDown={event => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
          const button = buttons[buttons.indexOf(event.target as HTMLButtonElement) + (event.key === "ArrowUp" ? -1 : 1)];
          event.preventDefault();
          button?.focus();
        }}>
          {page.rows.map((row, index) => {
            const { guest } = row;
            const name = String(guest.name || "Unnamed guest");
            const lastFour = String(guest.phone ?? "").replace(/\D/g, "").slice(-4);
            const stay = stayStatus(row, data.today);
            const Icon = stay.icon;
            const context = stay.detail || (row.lastCheckout ? "Last stay · " + guestDate(row.lastCheckout) : guest.email);
            return <div key={guest.id}>
              {(!index || stayStatus(page.rows[index-1], data.today).label !== stay.label) &&
                <h2 className="guest-group" data-stage={stay.order}><Icon size={16} aria-hidden="true" />{stay.label}</h2>}
              <button className="guest-row" type="button" title={name + " · " + guest.id + (lastFour.length === 4 ? " · •••• " + lastFour : "")} aria-pressed={guest.id === selected?.guest.id}
                onClick={event => selectProfile(guest.id, event.currentTarget)}>
                <GuestAvatar guestId={guest.id} />
                <span className="guest-row-copy">
                  <strong>{name} <GuestFlagBadges flags={row.flags} /></strong>
                  <small>{context || guest.id}{row.roomType && stay.detail ? " · " + row.roomType : ""}</small>
                </span>
                <span className="guest-row-end">
                  {row.inHouse && row.currentCheckout ? row.currentCheckout === data.today ? "Out today" : "Out " + guestDate(row.currentCheckout) :
                    row.arrivingToday && row.arrivalTime ? arrivalTime(row.arrivalTime) : lastFour.length === 4 ? "•••• " + lastFour : ""}
                  <GuestLoyalty guest={guest} />
                </span>
              </button>
            </div>;
          })}
        </div>}
        {data && page.total === 0 && <div className="guest-workspace-feedback guest-directory-empty">
          <h3>{activeFilters ? "No guests match these filters" : "No guest records"}</h3>
          {activeFilters && <p>Try another search or clear the filters.</p>}
        </div>}
        {data && page.pageCount > 1 && <TablePagination {...page} onPageChange={page.setPage} noun="guests" />}
      </section>
      <aside className="guest-profile-rail" aria-label="Guest profile">
        <button ref={backButton} type="button" className="btn btn-soft guest-back" onClick={backToDirectory}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to directory
        </button>
        {data && selected ? <ProfileRecord key={selected.guest.id} row={selected} role={role} today={data.today}
          onViewRoom={onViewRoom} outsideResults={!page.rows.includes(selected)}
          onViewReservation={onViewReservation} onFlagsChanged={() => void refresh()} /> : <div className="guest-workspace-feedback guest-profile-empty">
          <ContactRound size={25} aria-hidden="true" /><h2>Guest profile</h2>
          <p>Select a guest from the directory to view their profile.</p>
        </div>}
      </aside>
    </div>
  </div>;
}
