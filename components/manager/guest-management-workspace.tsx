"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BedDouble, CalendarClock, ContactRound, Star, UsersRound } from "lucide-react";
import { InboxEntry, InboxHeader, inboxPageSize } from "./staff-inbox";
import { ModuleSummaryCards } from "./module-summary-cards";
import { GuestAvatar, GuestFlagBadges, GuestLoyalty, GuestProfileDetails, guestDate, type GuestProfile } from "./guest-profile";
import { useHotelResource } from "./hotel-operations-client";
import { HavenSearchInput, HavenSkeletonList } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { sortTableRows, TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ALL_LOYALTY_TIERS, loyaltyTierOptions, matchesLoyaltyTier } from "@/lib/guest-loyalty";
import type { GuestDirectory, GuestDirectoryRow } from "@/lib/guest-directory";
import type { Role } from "@/lib/types";

const allGuests = { value: "all", label: "All guests", icon: UsersRound, tone: "active", hint: "Directory records", matches: () => true } as const;
const queues = [
  { value: "in_house", label: "In house", icon: BedDouble, tone: "done", hint: "Currently staying", matches: (row: GuestDirectoryRow) => row.inHouse },
  { value: "arriving", label: "Arriving today", icon: CalendarClock, tone: "today", hint: "Expected at Front Desk", matches: (row: GuestDirectoryRow) => row.arrivingToday },
  { value: "vip", label: "VIP guests", icon: Star, tone: "gold", hint: "Guests with a VIP flag", matches: (row: GuestDirectoryRow) => row.flags.includes("vip") },
  allGuests,
] as const;
const emptyRows: GuestDirectoryRow[] = [];

// Search both local and international PH prefixes, including partial input.
function phoneDigits(value: string) {
  return value.replace(/\D/g, "").replace(/^(?:0|(?:00)?63)(?=9)/, "");
}

function stayStatus(row: GuestDirectoryRow) {
  if (row.inHouse) return { status: "checked_in", label: "In house", detail: row.currentRoom ? `Room ${row.currentRoom}` : "Room unassigned" };
  if (row.arrivingToday) return { status: "pending", label: "Arriving today", detail: row.nextRoom ? `Room ${row.nextRoom}` : "Room unassigned" };
  if (row.nextArrival) return { status: "scheduled", label: "Upcoming", detail: guestDate(row.nextArrival) };
  return { status: "not_active", label: "No active stay", detail: "" };
}

function ProfileRecord({ row, role, today, outsideResults, onViewReservation, onFlagsChanged }: {
  row: GuestDirectoryRow;
  role: Role;
  today: string;
  outsideResults: boolean;
  onViewReservation: (id: string) => void;
  onFlagsChanged: () => void;
}) {
  const { data, loading, error, refresh } = useHotelResource<GuestProfile>(`/api/staff/guests/${encodeURIComponent(row.guest.id)}`);
  const guest = data?.guest ?? row.guest;
  const name = String(guest.name || "Unnamed guest");
  return <>
    <header className="guest-profile-header">
      <div className="guest-profile-identity">
        <GuestAvatar name={name} />
        <div><h2 tabIndex={-1} data-guest-profile-title>{name}</h2>
          <p>{guest.id} <GuestFlagBadges flags={row.flags} /></p>
        </div>
        <GuestLoyalty guest={guest} />
      </div>
      {outsideResults && <p className="guest-profile-pinned" role="status">Selected guest is outside this page of results.</p>}
    </header>
    {loading && !data && <div className="guest-workspace-feedback"><HavenSkeletonList lines={3} /></div>}
    {error && <div className="guest-workspace-feedback" role="alert"><p>{error}</p>
      <button type="button" className="btn btn-soft" onClick={() => void refresh()}>Retry profile</button>
    </div>}
    {data && <GuestProfileDetails directory profile={data} role={role} today={today} onViewReservation={onViewReservation} onFlagsChanged={onFlagsChanged}
      onProfileSaved={() => { void refresh(); onFlagsChanged(); }} />}
  </>;
}

export default function GuestManagementWorkspace({ role, search, setSearch, onViewReservation }: {
  role: Role;
  search: string;
  setSearch: (search: string) => void;
  onViewReservation: (id: string) => void;
}) {
  const { data, loading, error, refresh } = useHotelResource<GuestDirectory>("/api/staff/guests");
  const [queue, setQueue] = useState("all");
  const [tier, setTier] = useState(ALL_LOYALTY_TIERS);
  const [selectedId, setSelectedId] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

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
  const cards = useMemo(() => options.map(({ value, matches, ...card }) => ({
    ...card, queue: value, value: matching.filter(matches).length,
  })), [matching, options]);
  const filtered = useMemo(() => matching.filter(activeQueue.matches), [matching, activeQueue]);
  const page = useTablePagination(filtered, inboxPageSize);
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
      workspace.current?.querySelector<HTMLElement>("[data-guest-profile-title]")?.focus({ preventScroll: true });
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
      <div><small>{role === "front_desk" ? "Front Desk" : "Hotel operations"}</small><h1>Guest Management</h1></div>
    </header>
    {data && <ModuleSummaryCards layout="workload" ariaLabel="Guest quick filters" cards={cards}
      activeQueue={activeQueue.value} onSelect={value => changeQueue(value === activeQueue.value ? "all" : value)} />}
    <div className="si-tools">
      <HavenSearchInput value={search} label="Search guests" placeholder="Name, room, email or phone"
        onValueChange={value => { setSearch(value); page.setPage(1); }} debounceMs={120} />
      <HavenSelect value={activeQueue.value} ariaLabel="Filter guests" options={options} onChange={changeQueue} />
      <HavenSelect value={activeTier} ariaLabel="Filter by loyalty tier" options={tiers}
        onChange={value => { setTier(value); page.setPage(1); }} />
      {activeFilters && <button type="button" className="si-link" onClick={() => {
        setSearch(""); setTier(ALL_LOYALTY_TIERS); changeQueue("all");
      }}>Clear filters</button>}
      {data && <span className="si-result">{filtered.length} of {rows.length} guests</span>}
    </div>
    <div className="guest-management-grid">
      <section className="guest-directory si-box si-list" aria-label="Guest directory">
        <InboxHeader icon={ContactRound} title="Guest directory" hint="By name" />
        {error && <div className="guest-workspace-feedback" role="alert"><p>{data ? "Could not refresh the directory. Showing the last loaded results." : error}</p>
          <button type="button" className="btn btn-soft" onClick={() => void refresh()}>Retry directory</button>
        </div>}
        {loading && !data && <div className="guest-workspace-feedback"><HavenSkeletonList lines={5} /></div>}
        {data && <div className="si-entries">
          {page.rows.map(row => {
            const { guest } = row;
            const name = String(guest.name || "Unnamed guest");
            const lastFour = String(guest.phone ?? "").replace(/\D/g, "").slice(-4);
            const stay = stayStatus(row);
            const context = stay.detail || (row.lastCheckout ? `Last stay · ${guestDate(row.lastCheckout)}` : guest.email);
            return <div key={guest.id}>
              <InboxEntry selected={guest.id === selected?.guest.id} onSelect={button => selectProfile(guest.id, button)}
                icon={<GuestAvatar name={name} />}
                title={<span className="guest-directory-name">{name}<GuestFlagBadges flags={row.flags} /></span>}
                subtitle={<>{context && <span>{context} · </span>}<GuestLoyalty guest={guest} />
                  <span className="guest-directory-id">{guest.id}{lastFour.length === 4 && ` · •••• ${lastFour}`}</span></>}
                status={<StatusBadge status={stay.status} label={stay.label} showIcon={false} size="sm" />} />
            </div>;
          })}
        </div>}
          {data && page.total === 0 && <div className="guest-workspace-feedback guest-directory-empty">
            <h3>{activeFilters ? "No guests match these filters" : "No guest records"}</h3>
            {activeFilters && <p>Try another search or clear the filters.</p>}
          </div>}
        {data && page.total > 0 && <TablePagination {...page} onPageChange={page.setPage} noun="guests" />}
      </section>
      <aside className="guest-profile-rail" aria-label="Guest profile">
        <button ref={backButton} type="button" className="btn btn-soft guest-back" onClick={backToDirectory}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to directory
        </button>
        {data && selected ? <ProfileRecord key={selected.guest.id} row={selected} role={role} today={data.today}
          outsideResults={!page.rows.includes(selected)}
          onViewReservation={onViewReservation} onFlagsChanged={() => void refresh()} /> : <div className="guest-workspace-feedback guest-profile-empty">
          <ContactRound size={25} aria-hidden="true" /><h2>Guest profile</h2>
          <p>Select a guest from the directory to view their profile.</p>
        </div>}
      </aside>
    </div>
  </div>;
}
