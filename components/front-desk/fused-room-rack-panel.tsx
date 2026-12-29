"use client";

import { userMessage } from "@/lib/errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { canAccess, canDispatchReclean, canManageReservation } from "@/lib/permissions";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WalletCards, BedDouble, CalendarDays, ClipboardCheck, DoorOpen, Plus, QrCode, LogOut, Users, List, NotebookTabs, LayoutGrid, Rows3, Wrench, CalendarCheck, Brush, AlertCircle, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import { deskTime } from "@/lib/haven-today";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { Modal } from "@/components/ui/Modal";
import { ModalAction, ModalChips, ModalNote, ModalTiles, SideRoom, SideTicket } from "@/components/ui/modal-parts";
import { recleanReasons, type RecleanReason } from "@/lib/reclean";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenDataToolbar, HavenSearchInput, PageHeader } from "@/components/ui";
import { inReservationQueue, reservationQueues } from "@/lib/reservation-workspace";
import { HavenSelect } from "@/components/ui/haven-select";
import { useFrontOfficeRack } from "@/hooks/use-front-office-rack";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import BoardReservationTabs, { type BoardTab, type StayDesk } from "./board-reservation-tabs";
import { BillingDirectory } from "@/components/folios/billing-directory";
import { whenOf } from "@/lib/folios";
import BookingToolbar from "./booking-toolbar";
import type { BookingFilters } from "@/lib/booking-filters";
import type { Readiness } from "@/lib/hotel-operations";
import type { BookingDestination } from "@/lib/booking-presentation";
import RoomBoard, { roomCardStayDates, type BoardAction } from "./room-board";
import Image from "next/image";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import { roomReason } from "./room-presentation";
import RoomBoardOps from "./room-board-ops";
import RoomCalendar, { type CalendarSelection } from "./room-calendar";
import {
  assignableCell,
  calendarBars,
  addDays,
  roomOverview,
  unassignedArrivals,
  type RackReservation,
  type RackRoom,
} from "@/lib/room-rack";
import type { RecordItem, Role } from "@/lib/types";
import type { ToastTone } from "@/components/ui/toast-stack";
import { HavenSkeleton } from "@/components/ui/haven-skeleton";
import "./fused-room-rack-panel.css";
import "./reservation-workspace.css";

const asRecord = (value: object): RecordItem => value as unknown as RecordItem;
const isDailyQueue = (queue?: BoardTab): queue is "arrivals" | "departures" | "in_house" => queue === "arrivals" || queue === "departures" || queue === "in_house";
type BookingPage = {
  page: number;
  total: number;
  counts: Partial<Record<BoardTab, number>>;
  assessments?: Record<string, Readiness>;
  daily: RackReservation[];
  rows: RackReservation[];
};

export type RackFilters = {
  query: string; type: string; floor: string; status: string;
  calendar?: { from: string; days: number; selection: CalendarSelection };
};

const DENSITY = "haven-room-rack-density";
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const shortDay = (iso: string) => iso.slice(5).replace("-", "/");
const fullDay = (iso: string) => `${iso.slice(5).replace("-", "/")}/${iso.slice(0, 4)}`;

/**
 * Single stay-window control: the trigger shows the range ("09/28 –
 * 10/05/2026"), opening two native date inputs that apply immediately on
 * valid change. End date derives the 1–14 day window; no new
 * dependencies — native inputs per the repo date standard.
 */
function BoardDateRange({ from, days, onRange, notify }: {
  from: string;
  days: number;
  onRange: (from: string, days: number) => void;
  notify: (message: string, tone?: "info" | "success" | "warning" | "error") => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(addDays(from, days - 1));
  const end = addDays(from, days - 1);
  const label = days <= 1 ? `${fullDay(from)} · 1 day` : `${shortDay(from)} – ${fullDay(end)}`;
  const apply = (nextFrom: string, nextTo: string) => {
    if (!ISO_DAY.test(nextFrom) || !ISO_DAY.test(nextTo)) return;
    const span = Math.round((Date.parse(`${nextTo}T00:00:00Z`) - Date.parse(`${nextFrom}T00:00:00Z`)) / 86_400_000) + 1;
    if (span < 1) {
      notify("End date must be on or after the start date.", "warning");
      return;
    }
    if (span > 14) {
      setDraftTo(addDays(nextFrom, 13));
      notify("Window capped at 14 days.", "warning");
    }
    onRange(nextFrom, Math.min(14, span));
  };
  return (
    <div className="board-range" onKeyDown={e => {
      if (open && e.key === "Escape") { setOpen(false); toggle.current?.focus(); }
    }}>
      <button
        type="button"
        ref={toggle} className="board-range-trigger"
        aria-label={`Stay window, currently ${label}. Change dates`}
        aria-expanded={open}
        onClick={() => { setDraftFrom(from); setDraftTo(end); setOpen((v) => !v); }}
      >
        <CalendarDays size={15} aria-hidden="true" />
        <span aria-hidden="true">{label}</span>
      </button>
      {open && (
        <>
          <button type="button" className="board-range-backdrop" tabIndex={-1} aria-label="Close date picker" onClick={() => setOpen(false)} />
          <div className="board-range-pop" role="dialog" aria-label="Choose stay window">
            <label>From
              <input type="date" className="board-date-input" data-range="from" value={ISO_DAY.test(draftFrom) ? draftFrom : ""} required aria-required="true"
                onChange={(e) => { setDraftFrom(e.target.value); if (ISO_DAY.test(e.target.value)) {
                    const nextTo = e.target.value > draftTo ? addDays(e.target.value, days - 1) : draftTo;
                    setDraftTo(nextTo);
                    apply(e.target.value, nextTo);
                  } }} />
            </label>
            <label>To
              <input type="date" className="board-date-input" data-range="to" value={ISO_DAY.test(draftTo) ? draftTo : ""} min={ISO_DAY.test(draftFrom) ? draftFrom : undefined} required aria-required="true"
                onChange={(e) => { setDraftTo(e.target.value); if (ISO_DAY.test(e.target.value)) apply(draftFrom, e.target.value); }} />
            </label>
            <button type="button" className="btn btn-soft" onClick={() => { setOpen(false); toggle.current?.focus(); }}>Done</button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Room Reservations as an interactive Room Board: workload cards,
 * shared toolbar, type-grouped room cards, ops rail, and tabbed reservations
 * below. Every mutation reuses the existing assign / check-in / folio /
 * detail / dispatch routes — the board decides nothing the server does not
 * re-validate. ModuleSummaryCards owns the shared card layout.
 */
const BOOKING_REFERENCE = /^HVN-\d{6}-[0-9A-F]{6}$/i;

export default function FrontOfficeRack({
  role,
  onOpenFolio,
  onCheckIn,
  onViewRoom,
  onNewReservation,
  onWalkIn,
  onCheckOut,
  onScan,
  notify,
  initialView,
  initialTab,
  refreshVersion = 0,
  workspace = "combined",
  onNavigateRooms,
  onSwitchView,
  initialFilters,
  onOpenReservation = onOpenFolio,
  onManageRooms,
  housekeeping,
  initialRoomStatus,
  onOpenOversight,
  billing,
  desk,
}: {
  refreshVersion?: number;
  role: Role;
  onOpenFolio: (reservationId: string) => void;
  onCheckIn: (reservationId: string) => void;
  onViewRoom?: (room: RecordItem, actions?: BoardAction[]) => void;
  onNewReservation?: () => void;
  onWalkIn?: () => void;
  onCheckOut?: (item: RecordItem) => void;
  onScan?: () => void;
  /** Deep-link entry from Overview shortcuts — applied on mount and when changed. */
  initialView?: "board" | BoardTab;
  initialTab?: BoardTab;
  workspace?: "combined" | "rooms" | "reservations";
  onNavigateRooms?: () => void;
  onSwitchView?: (filters: RackFilters) => void;
  initialFilters?: RackFilters;
  onOpenReservation?: (id: string) => void;
  onManageRooms?: () => void;
  /** Opens the list of cleaning tasks for a role whose menu does not list it. */
  housekeeping?: { open: () => void; tasks?: number };
  onOpenOversight?: () => void;
  billing?: { active: boolean; change: (next: boolean) => void; cash?: () => void; drawerOpen?: boolean };
  desk?: StayDesk;
  initialRoomStatus?: "available";
  /** Transient feedback — the shared toast stack. Falls back to inline text. */
  notify?: (message: string, tone?: ToastTone) => void;
}) {
  const canViewRooms = canAccess(role, "rooms");
  const canAssign = canManageReservation(role);
  const [inlineCalendar, setInlineCalendar] = useState(false);
  const inRoomCalendar = workspace === "rooms" && inlineCalendar;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [calendarSelection, setCalendarSelection] = useState<CalendarSelection>(initialFilters?.calendar?.selection ?? {});
  const [query, setQuery] = useState(initialFilters?.query ?? "");
  const [typeFilter, setTypeFilter] = useState(initialFilters?.type ?? "all");
  const [statusFilter, setStatusFilter] = useState<string>(initialRoomStatus ?? initialFilters?.status ?? "all");
  const [floorFilter, setFloorFilter] = useState(initialFilters?.floor ?? "all");
  const [cardLayout, setCardLayout] = useState(() => {
    try { return localStorage.getItem(DENSITY) === "compact" ? "compact" : "large"; }
    catch { return "large"; }
  });
  function changeLayout(value: string) {
    setInlineCalendar(value === "calendar");
    if (value === "calendar") return;
    setCardLayout(value);
    try { localStorage.setItem(DENSITY, value); } catch { /* Keep it for this visit. */ }
  }
  const bookings = workspace === "reservations" && canViewRooms;
  const [todayActive, setTodayActive] = useState(bookings && !initialTab && !initialView);
  const [tab, setTab] = useState<BoardTab>(initialTab ?? (initialView && initialView !== "board" ? initialView : "all"));
  const entryView = !canViewRooms ? "all" : workspace === "rooms" ? "board" : initialView ?? (workspace === "reservations" ? "all" : "board");
  const [view, setView] = useState<"board" | BoardTab>(entryView);
  // The parent remounts this workspace when its section changes, so shortcut
  // and cross-module entries are applied through the initial state above.
  const [history, setHistory] = useState<(BookingPage & { key: string; boardOnly: boolean }) | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [preferredScope, setScope] = useState("window");
  // A full booking reference names one booking, so its dates must not hide it.
  const exactReference = BOOKING_REFERENCE.test(query.trim());
  const todayQueue = todayActive && !exactReference;
  const scope = todayQueue || isDailyQueue(tab) || exactReference ? "history" : preferredScope;
  const [filters, setFilters] = useState<BookingFilters>({});
  const [closedStatus, setClosedStatus] = useState("all");
  const [requestedPage, setRequestedPage] = useState<{ filter: string; page: number } | null>(null);
  const [activeRoom, setActiveRoom] = useState<RackRoom | null>(null);
  const [arrivalPick, setArrivalPick] = useState<RackRoom | null>(null);
  const [arrivalId, setArrivalId] = useState("");
  const [assignError, setAssignError] = useState("");
  const [dispatchRoom, setDispatchRoom] = useState<RackRoom | null>(null);
  const [recleanReason, setRecleanReason] = useState<RecleanReason>("Whole room");
  const [failedPhoto, setFailedPhoto] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Toast-first feedback: parent wires the shared stack; the inline line is
  // only a fallback so messages are never swallowed when unwired (tests).
  const say = (message: string, tone: ToastTone = "info") => {
    if (notify) notify(message, tone);
    else setNotice(message);
  };

  const today = useMemo(
    () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()),
    []
  );
  // Changing the date range must not move today's room conditions or action targets.
  const primary = useFrontOfficeRack(canViewRooms, workspace === "reservations" ? initialFilters?.calendar : undefined);
  const bookingHistoryWindow = workspace === "reservations" && (primary.from !== today || primary.days !== 7);
  const separateWindow = canViewRooms && (bookingHistoryWindow || inRoomCalendar);
  // The rooms workspace always keeps its operational rack. Browsing other nights
  // must never change the candidates, blockers or actions for today.
  const [defaultSchedule] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(max-width: 700px)").matches
    ? { from: addDays(today, -1), days: 3 } : { from: addDays(today, -2), days: 7 });
  const secondary = useFrontOfficeRack(separateWindow, workspace === "rooms" ? initialFilters?.calendar ?? defaultSchedule : undefined);
  const { from, days, setDays, setFrom, shift, goToday, snapshot, loading, error, reload } = inRoomCalendar ? secondary : primary;
  const { snapshot: operational, error: currentError, reload: reloadCurrent, loading: loadingCurrent } = bookingHistoryWindow ? secondary : primary;
  const currentMissing = separateWindow && !operational;
  const reservations = useMemo(() => snapshot?.reservations ?? [], [snapshot]);
  const rooms = useMemo(() => operational?.rooms ?? [], [operational]);
  const blockedIds = useMemo(() => new Set(operational?.blockedRoomIds ?? []), [operational]);
  const previousVersion = useRef(refreshVersion);
  useEffect(() => {
    if (previousVersion.current === refreshVersion) return;
    previousVersion.current = refreshVersion;
    void reload(true);
    if (separateWindow) void reloadCurrent(true);
  }, [refreshVersion, reload, reloadCurrent, separateWindow]);
  const canDispatch = canDispatchReclean(role);

  const advancedDay = todayQueue && Object.keys(filters).length > 0;
  const cashier = bookings && role === "front_desk" && billing?.active;
  const listFilter = cashier ? "scope=board&billing=1" : view === "board" ? "scope=board" : new URLSearchParams({
    scope, ...(scope === "window" ? { from, through: addDays(from, days - 1) } : {}),
    queue: tab, closed: closedStatus, search: query.trim().slice(0, 120), ...filters,
    ...(advancedDay ? { todayOnly: "1" } : {}),
  }).toString();
  const page = requestedPage?.filter === listFilter ? requestedPage.page : 1;
  const historyKey = `${listFilter}&page=${page}`;

  useEffect(() => {
    if (workspace === "rooms") return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      fetchPublic(`/api/staff/bookings?${historyKey}`, { cache: "no-store", signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error("Reservation history could not be loaded.");
        return readResponse(res);
      })
      .then((body) => {
        const rows = body.data as BookingPage | undefined;
        if (!rows || !Array.isArray(rows.rows) || !Array.isArray(rows.daily)) throw new Error("Reservation history could not be loaded.");
        if (controller.signal.aborted) return;
        setHistory({ ...rows, key: historyKey, boardOnly: view === "board" || !!cashier });
        setHistoryError("");
      })
      .catch(() => { if (!controller.signal.aborted) setHistoryError("Reservation history unavailable. Retry to load complete results."); })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    }, view === "board" ? 180 : 0);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [historyKey, refreshVersion, historyVersion, workspace, view, cashier]);

  const historyRefreshedAt = useRef(0);
  useVisibleRefresh(useCallback(() => {
    historyRefreshedAt.current = Date.now();
    setHistoryVersion(v => v + 1);
  }, []), 30_000, workspace !== "rooms");
  useEffect(() => {
    if (workspace === "rooms") return;
    const refresh = () => {
      // Coming back to the tab also focuses the window, and the refresh above already covers that.
      if (document.hidden || Date.now() - historyRefreshedAt.current < 1000) return;
      setHistoryLoading(true); setHistoryVersion(v => v + 1);
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [workspace]);

  function retryHistory() { setHistoryLoading(true); setHistoryVersion(v => v + 1); }

  const queue = useMemo(() => unassignedArrivals(operational?.reservations ?? []), [operational]);
  const types = useMemo(() => [...new Set(rooms.map((r) => r.type))], [rooms]);
  const floors = useMemo(() => [...new Set(rooms.map((r) => String(r.floor ?? "—")))], [rooms]);
  const calendarView = inRoomCalendar || (workspace === "reservations" && view === "board");
  const historyAvailable = history !== null && !historyError;
  // The paged booking RPC owns balances. Use the rack only to fill optional
  // arrival times for stays visible in the current window.
  const rackDates = useMemo(() => new Map([...(operational?.reservations ?? []), ...reservations]
    .map(stay => [stay.id, stay])), [operational, reservations]);
  const dailyRows = useMemo(() => historyAvailable ? history.daily : [], [historyAvailable, history]);
  const hotelDayRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dailyRows.filter(row => (row.status === "checked_in" || inReservationQueue(row, "arrivals", today))
      && (!needle || [row.guest_name, row.confirmation_number, row.room_number, row.id]
        .filter(Boolean).join(" ").toLowerCase().includes(needle)));
  }, [dailyRows, query, today]);
  // One hotel-day snapshot drives both the cards and the unfiltered queue counts.
  const daily = useMemo(() => {
    const rows = history?.daily ?? [];
    const arrivals = rows.filter(stay => inReservationQueue(stay, "arrivals", today));
    const departures = rows.filter(stay => inReservationQueue(stay, "departures", today));
    const inHouse = rows.filter(stay => inReservationQueue(stay, "in_house", today));
    return {
      counts: { arrivals: arrivals.length, departures: departures.length, in_house: inHouse.length },
      unassigned: arrivals.filter(stay => !stay.room_id).length,
      withBalance: departures.filter(stay => Number(stay.folio_balance) > 0).length,
      overdue: inHouse.filter(stay => stay.check_out.slice(0, 10) < today).length,
    };
  }, [history, today]);
  const states = useMemo(() => roomOverview(rooms, operational?.reservations ?? [], today, blockedIds), [rooms, operational, today, blockedIds]);
  const counts = useMemo(() => {
    const totals = { available: 0, occupied: 0, dirty: 0, reserved: 0, out_of_service: 0 };
    let departures = 0, cleaningDue = 0;
    for (const { state, stay, next } of states.values()) {
      totals[state]++;
      if (state === "occupied" && stay?.check_out.slice(0, 10) === today) departures++;
      if (state === "dirty" && next && next.check_in.slice(0, 10) <= today) cleaningDue++;
    }
    return { ...totals, departures, cleaningDue };
  }, [states, today]);

  const roomAttention = useMemo(() => rooms.flatMap(room => {
    const entry = states.get(room.id);
    const arrival = entry?.next;
    const due = !!arrival && arrival.check_in.slice(0, 10) <= today;
    if (room.administratively_active === false && !due) return [];
    const blocked = blockedIds.has(room.id);
    const reason = roomReason(room, blocked) || (due && entry?.state === "occupied" ? "Guest still in house" : "");
    if (!reason) return [];
    const tone = due ? "due" : blocked || entry?.state === "out_of_service" ? "blocked" : "pending";
    return [{ room, reason, due, tone, date: (arrival?.check_in ?? "9999-12-31") + (arrival?.expected_arrival || "99:99") }];
  }).sort((a, b) => a.date.localeCompare(b.date) || a.room.number.localeCompare(b.room.number, undefined, { numeric: true })),
  [blockedIds, rooms, states, today]);
  const attentionIds = useMemo(() => new Set(roomAttention.map(entry => entry.room.id)), [roomAttention]);

  const visibleRooms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matchingRooms = new Set<string>();
    if (needle) {
      const matchingBookings = new Set<string>();
      for (const r of reservations) {
        if (!`${r.guest_name ?? ""} ${r.confirmation_number ?? ""} ${r.id}`.toLowerCase().includes(needle)) continue;
        matchingBookings.add(r.id);
        if (r.room_id) matchingRooms.add(r.room_id);
      }
      for (const segment of snapshot?.assignments ?? []) {
        if (segment.status !== "cancelled" && matchingBookings.has(segment.reservation_id)) matchingRooms.add(segment.room_id);
      }
    }
    return rooms.filter((room) => {
      if (typeFilter !== "all" && room.type !== typeFilter) return false;
      if (floorFilter !== "all" && String(room.floor ?? "—") !== floorFilter) return false;
      if (statusFilter === "attention" ? !attentionIds.has(room.id) : statusFilter !== "all" && states.get(room.id)?.state !== statusFilter) return false;
      if (!needle) return true;
      if (`${room.number} ${room.type} ${room.floor ?? ""}`.toLowerCase().includes(needle)) return true;
      return matchingRooms.has(room.id);
    });
  }, [attentionIds, rooms, reservations, query, typeFilter, floorFilter, statusFilter, states, snapshot?.assignments]);

  const hasActiveFilters = query.trim() !== "" || typeFilter !== "all" || statusFilter !== "all" || floorFilter !== "all";
  const rackHint = (hint: string) => operational ? hint : "Room status unavailable";
  const dailyHint = (hint: string) => historyAvailable ? hint : "Awaiting booking data";
  const candidates = useMemo(() => {
    const byType = new Map<string, RackReservation[]>();
    if (!canAssign || workspace === "reservations") return byType;
    for (const guest of queue) {
      const waiting = byType.get(guest.room_type) ?? [];
      waiting.push(guest);
      byType.set(guest.room_type, waiting);
    }
    return byType;
  }, [queue, canAssign, workspace]);
  const allocations = useMemo(() => candidates.size && operational ? calendarBars(operational.reservations, operational.from, operational.days, operational.assignments) : null,
    [candidates, operational]);
  function compatible(room: RackRoom) {
    if (states.get(room.id)?.state !== "available" || blockedIds.has(room.id)) return [];
    const waiting = candidates.get(room.type) ?? [];
    const bars = allocations?.get(room.id);
    return bars?.length ? waiting.filter(r => assignableCell(room, r, bars).ok) : waiting;
  }
  const selectedRoom = arrivalPick && rooms.find(r => r.id === arrivalPick.id);
  const arrivals = selectedRoom ? compatible(selectedRoom) : [];
  const arrival = arrivals.find(r => r.id === arrivalId);
  const list = history && !history.boardOnly && !historyError ? history : null;
  const updating = !!list && list.key !== historyKey;
  const refined = !!query.trim() || Object.keys(filters).length > 0;
  const localDay = todayQueue && !advancedDay;
  const deskRows = useMemo(() => (localDay ? hotelDayRows : list?.rows ?? []).map(row => {
    const rack = rackDates.get(row.id);
    if (!rack || rack.check_in !== row.check_in || rack.check_out !== row.check_out) return row;
    return { ...row, expected_arrival: row.expected_arrival ?? rack.expected_arrival };
  }), [localDay, hotelDayRows, list, rackDates]);
  const queueCounts = Object.fromEntries(reservationQueues.map(({ value }) => [
    value, refined ? !todayQueue && value === tab && !updating ? list?.total : undefined
      : isDailyQueue(value) ? historyAvailable ? daily.counts[value] : undefined
      : isDailyQueue(tab) || updating ? undefined : list?.counts[value],
  ]));

  function resetList() {
    setQuery("");
    setTodayActive(bookings);
    setTab("all");
    setView("all");
    setFilters({});
    setClosedStatus("all");
    setScope("window");
    setRequestedPage(null);
  }

  function openBooking(row: RackReservation, destination: BookingDestination) {
    if (destination === "arrival" && canAssign) onCheckIn(row.id);
    else if (destination === "checkout" && canAssign && onCheckOut) onCheckOut(asRecord(row));
    else if (destination === "folio" && canAssign) onOpenFolio(row.id);
    else onOpenReservation(row.id);
  }
  function selectQueue(target: string) {
    if (target === "ready") {
      if (workspace === "reservations" && onNavigateRooms) { onNavigateRooms(); return; }
      setTypeFilter("all"); setFloorFilter("all"); setStatusFilter("available"); setView("board");
      return;
    } else {
      const queue = target === "today" ? "all" : target as BoardTab;
      setTodayActive(target === "today");
      if (exactReference && target === "today") setQuery("");
      if (target === "closed" || target === "upcoming") setScope("history");
      setTab(queue); setView(queue); setClosedStatus("all");
    }
    setRequestedPage(null);
  }

  async function assign(reservation: RackReservation, room: RackRoom) {
    if (blockedIds.has(room.id)) {
      setAssignError("Room is maintenance-blocked — resolve the work order before assigning.");
      return;
    }
    const latestRoom = rooms.find(r => r.id === room.id);
    const latestArrival = latestRoom && compatible(latestRoom).find(r => r.id === reservation.id);
    if (!latestRoom || !latestArrival || latestArrival.check_in !== reservation.check_in || latestArrival.check_out !== reservation.check_out) {
      setAssignError("This assignment has changed. Review the room and arrival again.");
      return;
    }
    const bars = allocations?.get(room.id) ?? [];
    const check = assignableCell(latestRoom, latestArrival, bars);
    if (!check.ok) {
      setAssignError((check as { reason: string }).reason);
      return;
    }
    setBusy(true);
    setAssignError("");
    setNotice("");
    try {
      const res = await fetchPublic(`/api/front-desk/reservations/${reservation.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: latestRoom.number, reason: "Assigned from Room Rack" }),
      });
      const body = (await readResponse(res)) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Unable to assign room.");
      setArrivalPick(null);
      setActiveRoom(null);
      await reloadCurrent();
      if (inRoomCalendar) await reload();
      setHistoryVersion(v => v + 1);
      onCheckIn(reservation.id);
    } catch (cause) {
      setAssignError(userMessage(cause, "Unable to assign room."));
    } finally {
      setBusy(false);
    }
  }

  async function dispatch(room: RackRoom) {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetchPublic(`/api/front-desk/rooms/${encodeURIComponent(room.id)}/reclean`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: recleanReason }),
      });
      const body = (await readResponse(res)) as { error?: string; data?: { created: boolean; reasonSaved?: boolean } };
      if (!res.ok) throw new Error(body.error ?? "Unable to dispatch housekeeping.");
      setDispatchRoom(null);
      setActiveRoom(null);
      say(body.data?.created === false ? `Room ${room.number} already has a cleaning task.` : body.data?.reasonSaved === false ? `Reclean dispatched for room ${room.number}. The reason was not saved, so tell Housekeeping.`
        : `Reclean dispatched for room ${room.number}.`, body.data?.reasonSaved === false ? "warning" : "success");
      await reloadCurrent();
      if (inRoomCalendar) await reload();
    } catch (cause) {
      say(userMessage(cause, "Unable to dispatch housekeeping."), "error");
    } finally {
      setBusy(false);
    }
  }

  function roomActions(room: RackRoom): BoardAction[] {
    const board = states.get(room.id);
    const actions: BoardAction[] = [];
    if (!board) return actions;
    const stay = board.stay ?? board.upcoming ?? (board.state === "available" ? board.linked : null);
    const canStart = canAssign && board.state === "reserved" && stay?.status === "confirmed" && stay.check_in.slice(0, 10) === today &&
      room.status === "available" && room.housekeeping === "clean" && !blockedIds.has(room.id);
    const departure = canAssign && !!onCheckOut && stay?.status === "checked_in" && stay.check_out.slice(0, 10) <= today;
    if (stay) actions.push({
      label: stay.status === "checked_in" ? "View folio" : "View reservation",
      primary: !canStart && !departure && !roomReason(room, blockedIds.has(room.id)),
      hint: `${stay.guest_name ?? stay.confirmation_number ?? "Stay"} · ${roomCardStayDates(stay)}`,
      onSelect: () => { setActiveRoom(null); (stay.status === "checked_in" ? onOpenFolio : onOpenReservation)(stay.id); },
    });
    const matches = compatible(room);
    if (matches.length) actions.push({
      label: "Assign arrival…", primary: true,
      hint: `${matches.length} compatible arrival${matches.length === 1 ? "" : "s"}`,
      onSelect: () => { setActiveRoom(null); setAssignError(""); setArrivalId(matches.length === 1 ? matches[0].id : ""); setArrivalPick(room); },
    });
    if (canStart && stay)
      actions.push({ kind: "check-in", label: "Check in guest", primary: true, hint: stay.guest_name ?? undefined, onSelect: () => { setActiveRoom(null); onCheckIn(stay.id); } });
    if (canAssign && stay?.status === "checked_in" && onCheckOut)
      actions.push({ kind: "check-out", label: "Check out guest", primary: departure, hint: stay.guest_name ?? undefined, onSelect: () => { setActiveRoom(null); onCheckOut(asRecord(stay)); } });
    if (board.state === "dirty" && (room.status === "dirty" || room.housekeeping === "dirty") && !blockedIds.has(room.id) && canDispatch)
      actions.push({ label: "Dispatch reclean", hint: "Creates an urgent housekeeping task", onSelect: () => { setActiveRoom(null); setRecleanReason("Whole room"); setDispatchRoom(room); } });
    if (!canAssign && board.state === "available")
      actions.push({ label: "Assignment is Front Desk only", hint: "This view is read-only for your role",         onSelect: () => { setActiveRoom(null); say("Room assignment and check-in are Front Desk operations — this view is read-only for your role."); } });
    return actions;
  }

  // The dossier and quick menu use the same role-checked actions.
  function openRoom(room: RackRoom, tab?: "maintenance" | "housekeeping") {
    if (onViewRoom) {
      onViewRoom(asRecord({ id: room.id, number: room.number, type: room.type, floor: room.floor, status: room.status, housekeeping: room.housekeeping, initial_tab: tab }), roomActions(room));
      return;
    }
    setActiveRoom(room);
  }

  if (canViewRooms && !inRoomCalendar && loading && !snapshot) return <div className="rack-skeleton" role="status" aria-label="Loading room rack"><HavenSkeleton radius={8} /><HavenSkeleton radius={8} /><HavenSkeleton radius={8} width="60%" /></div>;
  if (canViewRooms && !inRoomCalendar && error && !snapshot) return <div className="rack-error" role="alert"><p>{error}</p><button type="button" onClick={() => void reload()}>Retry</button></div>;

  const refreshButton = <button type="button" className="room-refresh" aria-label="Refresh room data" title="Refresh room data" disabled={loading}
              onClick={() => { void reload(); if (separateWindow) void reloadCurrent(); if (workspace === "reservations") retryHistory(); }}>
              <RefreshCw size={14} aria-hidden="true" /><span>{loading ? "Refreshing…" : error ? "Refresh failed" : snapshot?.fetchedAt ?
                `Updated ${new Date(snapshot.fetchedAt).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })}` : "Refresh"}</span>
            </button>;
  const visibleIds = new Set(visibleRooms.map(room => room.id));
  const dueRooms = roomAttention.filter(entry => entry.due && visibleIds.has(entry.room.id));
  const attentionCount = dueRooms.length;
  const layout = inRoomCalendar ? "calendar" : cardLayout;
  const lead = dueRooms[0];
  const photo = lead?.room.room_type_photo_url;
  const arrivalDue = lead && states.get(lead.room.id)?.next;
  const switchView = () => onSwitchView?.({
    query, floor: floorFilter, type: typeFilter, status: statusFilter === "attention" ? "all" : statusFilter,
    calendar: calendarView ? { from, days, selection: calendarSelection } : initialFilters?.calendar,
  });

  const bookingViews = workspace === "reservations" && canViewRooms &&
    <SlidingRail active={cashier ? "billing" : view} role="group" aria-label="Bookings view">
      <button type="button" aria-pressed={!cashier && view !== "board"} onClick={() => { if (cashier) billing?.change(false); setView(tab); }}><NotebookTabs size={17} aria-hidden /> Desk</button>
      <button type="button" aria-pressed={!cashier && view === "board"} onClick={() => { if (cashier) billing?.change(false); setView("board"); }}><CalendarDays size={16} aria-hidden /> Calendar</button>
      {billing && <button type="button" aria-pressed={!!cashier} onClick={() => billing.change(true)}><WalletCards size={16} aria-hidden /> Billing</button>}
    </SlidingRail>;

  if (cashier && billing && desk) {
    const loaded = history?.key === historyKey;
    const refresh = () => { retryHistory(); if (desk.selected) desk.select(desk.selected); };
    return <div className="reservation-workspace front-office-workspace front-office-bookings">
      <PageHeader variant="default" title="Billing & payments" actions={<>{bookingViews}
        {billing.cash && <button className="btn btn-soft" type="button" onClick={billing.cash}>Cash drawer{billing.drawerOpen == null ? "" : billing.drawerOpen ? " · Open" : " · Closed"}</button>}
        <button className="btn btn-soft" type="button" disabled={historyLoading} onClick={refresh}><RefreshCw size={16} aria-hidden /> Refresh</button>
      </>} />
      {historyError && !historyLoading ? <div role="alert" className="rack-error">Balances unavailable. <button type="button" onClick={refresh}>Retry</button></div> :
        !loaded ? <div role="status" aria-label="Loading daily folios"><HavenSkeleton radius={14} /></div> :
        <BillingDirectory scope="In-house & due arrivals" selected={desk.selected} onSelect={desk.select} suspended={desk.suspended}
          rows={dailyRows.map(row => ({
            id: row.id, reservationId: row.id, guest: row.guest_name || "Guest", confirmation: row.confirmation_number,
            room: row.room_number ?? null, roomType: row.room_type, date: row.check_out,
            when: whenOf(row, today), due: row.folio_balance ?? null, credit: row.folio_credit ?? null,
            missed: row.status !== "checked_in" && row.check_in < today,
            overstay: row.status === "checked_in" && row.check_out < today,
          }))}>
          {row => desk.error ? <div role="alert" className="rack-error">Unable to load this folio. <button type="button" onClick={() => desk.select(row.id)}>Retry</button></div>
            : desk.content ?? <p role="status">Loading folio…</p>}
        </BillingDirectory>}
    </div>;
  }

  const bookingSummary = bookings && <div className="stay-pulse" role="group" aria-label="Front office summary">
        <button type="button" onClick={() => selectQueue("ready")}><DoorOpen size={16} aria-hidden="true" />
          Rooms ready <b>{operational ? counts.available : "—"}</b></button>
        {historyAvailable && <>
          {daily.unassigned > 0 && <button type="button" onClick={() => selectQueue("arrivals")}>{daily.unassigned} without a room</button>}
          {daily.withBalance > 0 && <button type="button" onClick={() => selectQueue("departures")}>{daily.withBalance} with balance due</button>}
          {daily.overdue > 0 && <button type="button" className="stay-late" onClick={() => selectQueue("in_house")}>{daily.overdue} past checkout date</button>}
        </>}
        {!calendarView && refreshButton}
      </div>;

  return (
    <div data-booking-list={view !== "board"} data-room-view={view === "board"} className={`reservation-workspace${workspace !== "combined" ? " front-office-workspace" : ""}${workspace === "rooms" ? " room-management-workspace" : ""}${workspace === "reservations" ? " front-office-bookings" : ""}`}>
      <PageHeader variant="default" title={workspace === "rooms" ? "Room Management" : workspace === "reservations" ? "Bookings" : "Room Bookings"} subtitle={workspace === "combined" ? "Prepare arrivals, manage in-house stays, and review departures." : undefined} actions={(workspace !== "combined" || onScan || onNewReservation || onWalkIn || onManageRooms) && <>
            {bookingViews}
            {workspace === "rooms" && !calendarView && canViewRooms && refreshButton}
            {workspace === "rooms" && canViewRooms && <SlidingRail data-icons active={layout} role="group" aria-label="Room view">
              {([["large", "Detailed", LayoutGrid], ["compact", "Compact", Rows3], ["calendar", "Calendar", CalendarDays]] as const).map(([key, label, Icon]) =>
                <button key={key} type="button" aria-label={label} title={label} aria-pressed={layout === key} onClick={() => changeLayout(key)}><Icon size={18} aria-hidden="true" /></button>)}
            </SlidingRail>}
            {onSwitchView && canViewRooms && calendarView &&
              <button type="button" className="btn btn-soft" onClick={switchView}>
                {inRoomCalendar ? <CalendarDays size={16} aria-hidden="true" /> : <LayoutGrid size={16} aria-hidden="true" />}
                {inRoomCalendar ? "Bookings" : "Room Rack"}
              </button>}
            {workspace === "rooms" && onManageRooms && <button type="button" className="btn btn-soft" onClick={onManageRooms}>Manage rooms</button>}
            {workspace === "rooms" && housekeeping && <button type="button" className="btn btn-soft" onClick={housekeeping.open}
              aria-label={housekeeping.tasks ? `Housekeeping, ${housekeeping.tasks} open ${housekeeping.tasks === 1 ? "task" : "tasks"}` : undefined}>
              <ClipboardCheck size={17} aria-hidden="true" /> <span>Housekeeping</span>
              {!!housekeeping.tasks && <b>{housekeeping.tasks}</b>}
            </button>}
            {onOpenOversight && role === "manager" && <button type="button" className="btn btn-soft" onClick={onOpenOversight}>Manager oversight</button>}
            {onScan && (
              <button type="button" className="btn btn-soft" onClick={onScan} aria-label="Scan QR">
                <QrCode size={17} aria-hidden="true" /> <span>Scan QR</span>
              </button>
            )}
            {canAssign && onWalkIn && <button type="button" className="btn btn-soft" onClick={onWalkIn}>Walk-in</button>}
            {canAssign && onNewReservation && (
              <button type="button" className="btn btn-accent" onClick={onNewReservation}>
                <Plus size={17} aria-hidden="true" /> <span>New booking</span>
              </button>
            )}
          </>} />

      {calendarView && bookingSummary}
      {workspace !== "rooms" && !bookings && <ModuleSummaryCards
        layout="workload" ariaLabel="Front office summary"
        activeQueue={view === "board" ? statusFilter === "available" ? "ready" : undefined : tab}
        onSelect={selectQueue} cards={[
              { label: "Arrivals today", value: historyAvailable ? daily.counts.arrivals : "—", hint: dailyHint(daily.counts.arrivals ? `${daily.unassigned} without a room` : "No arrivals pending"), tone: "today", icon: CalendarDays, queue: "arrivals" },
              { label: "Departures today", value: historyAvailable ? daily.counts.departures : "—", hint: dailyHint(daily.withBalance ? `${daily.withBalance} with balance due` : "Due to check out"), tone: "today", icon: LogOut, queue: "departures" },
              { label: "In-house", value: historyAvailable ? daily.counts.in_house : "—", hint: dailyHint(daily.overdue ? `${daily.overdue} past checkout date` : "Current stays"), tone: "active", icon: BedDouble, queue: "in_house" },
              canViewRooms
                ? { label: "Rooms ready", value: operational ? counts.available : "—", hint: rackHint(`${counts.dirty} awaiting turnover`), tone: "done", icon: DoorOpen, queue: "ready" }
                : { label: "Closed", value: historyAvailable ? history.counts.closed ?? "—" : "—", hint: "Completed, cancelled and no-show", tone: "done", icon: CalendarDays, queue: "closed" },
            ]}
      />}

      {workspace === "rooms" && !calendarView && cardLayout === "large" && lead && arrivalDue &&
        <section className="rack-turnover" aria-label="Rooms needing attention">
          <button type="button" aria-haspopup="dialog" data-tone={lead.tone} onClick={() => openRoom(lead.room)}>
            <span className="rack-priority-room">
              {photo && photo !== failedPhoto && <Image src={photo} width={82} height={64} alt="" unoptimized={roomPhotoNeedsDirectUrl(photo)} onError={() => setFailedPhoto(photo)} />}
              <small><CalendarCheck size={15} aria-hidden="true" /> {attentionCount} {attentionCount === 1 ? "arrival" : "arrivals"} due</small>
              <strong>Room {lead.room.number} · {arrivalDue.guest_name || arrivalDue.confirmation_number || "Arrival"}</strong>
            </span>
            <span><small>Condition now</small><strong>{lead.reason}</strong></span>
            <span><small>Check-in</small><strong>{arrivalDue.check_in.slice(0, 10) === today ? "Today" : fullDay(arrivalDue.check_in.slice(0, 10))}{/^\d{2}:\d{2}/.test(arrivalDue.expected_arrival ?? "") ? " · " + deskTime(String(arrivalDue.expected_arrival)) : ""}</strong></span>
            <span>View room <ChevronRight size={17} aria-hidden="true" /></span>
          </button>
        </section>}
    <section aria-label={workspace === "rooms" ? "Room management" : canViewRooms ? "Room reservations" : "Booking list and filters"} className="data-panel room-rack">
      {workspace === "combined" && <SlidingRail active={view} role="group" aria-label="Room bookings views">
        <button type="button" className={view === "board" ? "active" : ""} aria-pressed={view === "board"} onClick={() => setView("board")}>Board</button>
        <button type="button" className={view !== "board" ? "active" : ""} aria-pressed={view !== "board"} onClick={() => { setView("all"); setTab("all"); }}>Desk</button>
      </SlidingRail>}
      {notice && !notify && <p role="status" className="rack-notice">{notice}</p>}
      {error && (snapshot || inRoomCalendar) && <div role="alert" className="rack-notice">{error} {snapshot && "Displayed room data may be out of date."} <button type="button" className="btn btn-soft" onClick={() => void reload()}>Retry room board</button></div>}
      <div className={`board-layout${view === "board" ? " room-calendar-layout" : ""}`}>
        <div className="board-main" data-filters-open={filtersOpen}>
          {view === "board" && (calendarView || workspace !== "rooms") && <div className="calendar-toolbar">
            {calendarView ? <div className="board-date-nav" role="group" aria-label="Calendar date navigation">
              <div className="calendar-step">
                <button type="button" className="board-nav-btn" onClick={() => shift(-days)} aria-label="Previous dates"><ChevronLeft size={16} /></button>
                <button type="button" className="board-nav-btn board-nav-btn-today" onClick={() => { setCalendarSelection({ ...calendarSelection, date: today }); goToday(); }}>Today</button>
                <button type="button" className="board-nav-btn" onClick={() => shift(days)} aria-label="Next dates"><ChevronRight size={16} /></button>
              </div>
              <BoardDateRange from={from} days={days} notify={message => say(message, "warning")} onRange={(nextFrom, nextDays) => { setFrom(nextFrom); setDays(nextDays); }} />
              <SlidingRail active={String(days)} role="group" aria-label="Days in calendar">
                {[3, 7, 14].map(n => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}
              </SlidingRail>
            </div> : <div className="front-office-view" role="group" aria-label="Room card layout">
              <button type="button" aria-pressed={cardLayout === "compact"} onClick={() => changeLayout("compact")}><LayoutGrid size={15} aria-hidden="true" />Compact</button>
              <button type="button" aria-pressed={cardLayout === "large"} onClick={() => changeLayout("large")}><List size={16} aria-hidden="true" />Detailed</button>
            </div>}
            {refreshButton}
          </div>}
          {view === "board" && <button type="button" className="room-filters-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            Filters{[typeFilter, floorFilter, statusFilter].some(value => value !== "all") ? " · Active" : ""}
          </button>}
          {view === "board" ? <HavenDataToolbar
            label={calendarView ? "Booking search and filters" : "Room search and filters"}
            filtersLayout="compact"
            search={<HavenSearchInput value={query} onValueChange={setQuery}
              label={calendarView && workspace === "reservations" ? "Search bookings" : "Search rooms"} placeholder="Room, guest or reference" />}
            advancedFilters={<>
                <div className="haven-filter"><HavenSelect value={typeFilter} onChange={setTypeFilter} ariaLabel="Filter by room type" options={[{ value: "all", label: "All room types" }, ...types.map(t => ({ value: t, label: t }))]} /></div>
                {(workspace !== "rooms" || calendarView) && <div className="haven-filter"><HavenSelect value={statusFilter} onChange={setStatusFilter} ariaLabel="Filter by room status" options={[{ value: "all", label: "All statuses" }, ...(workspace === "rooms" ? [{ value: "attention", label: "Needs attention" }] : []), { value: "available", label: "Ready" }, { value: "occupied", label: "Occupied" }, { value: "dirty", label: "Turnover due" }, { value: "reserved", label: "Reserved" }, { value: "out_of_service", label: "Out of service" }]} /></div>}
                <div className="haven-filter"><HavenSelect value={floorFilter} onChange={setFloorFilter} ariaLabel="Filter by floor" options={[{ value: "all", label: "All floors" }, ...floors.map(f => ({ value: f, label: `Floor ${f}` }))]} /></div>
            </>}
            onClearFilters={() => { setQuery(""); setTypeFilter("all"); setStatusFilter("all"); setFloorFilter("all"); }}
            hasActiveFilters={hasActiveFilters}
          /> : <BookingToolbar summary={bookingSummary}
            query={query} onSearch={setQuery} autoFocus={workspace === "reservations" && isDailyQueue(initialTab)}
            filters={filters} onFilters={setFilters} roomTypes={types} canOperate={canAssign}
            tab={tab} onQueue={selectQueue} counts={queueCounts}
            todayActive={bookings ? todayQueue : undefined}
            todayCount={historyAvailable && !updating ? advancedDay ? list?.total : Object.keys(filters).length ? undefined : hotelDayRows.length : undefined}
            scope={scope} onScope={setScope} daily={isDailyQueue(tab) || todayQueue} closed={closedStatus}
            onClosed={setClosedStatus} onReset={resetList}
            range={workspace === "reservations" && <BoardDateRange from={from} days={days}
              notify={message => say(message, "warning")} onRange={(start, length) => { setFrom(start); setDays(length); }} />}
            note={todayQueue || isDailyQueue(tab) && bookings ? ""
              : scope === "history" ? "Full booking history · All dates" : `${fullDay(from)} – ${fullDay(addDays(from, days - 1))} · Overlapping stays`}
          />}
          {workspace === "rooms" && !calendarView && <div className="rack-status-nav" role="group" aria-label="Front office summary">
            {([
              ["all", "All rooms", rooms.length, BedDouble], ["available", "Ready", counts.available, DoorOpen],
              ["occupied", "Occupied", counts.occupied, Users], ["reserved", "Reserved", counts.reserved, CalendarCheck],
              ["dirty", "Cleaning", counts.dirty, Brush], ["out_of_service", "Out of service", counts.out_of_service, Wrench],
              ["attention", "Needs attention", roomAttention.length, AlertCircle],
            ] as const).map(([key, label, amount, Icon]) => <button key={key} type="button" data-kind={key}
              aria-pressed={statusFilter === key} onClick={() => setStatusFilter(statusFilter === key ? "all" : key)}>
              <Icon size={16} aria-hidden="true" />{label}<b>{amount}</b>
              {key === "occupied" && counts.departures > 0 && <span> · {counts.departures} due out</span>}
              {key === "dirty" && counts.cleaningDue > 0 && <span> · {counts.cleaningDue} due in</span>}
            </button>)}
          </div>}
          {separateWindow && currentError && <div role="alert" className="rack-notice">
            Current room conditions {currentMissing ? "unavailable" : "may be outdated"}. <button type="button" className="btn btn-soft" onClick={() => void reloadCurrent()}>Retry current rooms</button>
          </div>}
          {workspace === "reservations" && calendarView && <RoomBoardOps compact reservations={dailyRows} rooms={rooms} blockedRoomIds={blockedIds} today={today} onOpenFolio={onOpenReservation} onCheckIn={canAssign ? onCheckIn : undefined} error={historyError} loading={historyLoading} onRetry={retryHistory} />}
          {view === "board" ? calendarView ? (snapshot?.from !== from || snapshot?.days !== days || currentMissing) ? <p role="status">{loading || loadingCurrent && currentMissing ? "Loading assignments for selected dates…" : "Booking allocations unavailable for selected dates. Retry the calendar."}</p> : <RoomCalendar byFloor={workspace === "rooms"} bookingSearch={bookings ? query : undefined} states={states} rooms={visibleRooms} reservations={reservations} assignments={snapshot?.assignments} from={from} days={days} today={today} blockedRoomIds={blockedIds} selection={calendarSelection} onSelection={setCalendarSelection} onSelectRoom={openRoom} onOpenReservation={onOpenReservation} /> : (
            <RoomBoard
              byFloor={workspace === "rooms"}
              rooms={visibleRooms}
              entries={states}
              today={today}
              blockedRoomIds={blockedIds}
              largeCards={cardLayout === "large"}
              onSelectRoom={openRoom}
              roomActions={roomActions}
            />
          ) : historyError ? <div className="rack-error" role="alert">
            <p>{historyError}</p><button type="button" disabled={historyLoading} onClick={retryHistory}>Retry history</button>
          </div> : !list ? <div className="booking-loading" role="status" aria-label="Loading booking history">
            {canViewRooms && <aside aria-label="Needs attention" aria-busy="true"><HavenSkeleton height={70} /></aside>}
            <HavenSkeleton height={44} /><HavenSkeleton height={76} /><HavenSkeleton height={76} />
          </div> : <BoardReservationTabs reservations={deskRows} split={bookings} desk={desk} localDay={localDay} daily={canViewRooms ? dailyRows : []}
            serverPage={{ page: list.page, total: list.total, onChange: page => setRequestedPage({ filter: listFilter, page }) }}
            today={today} onOpen={openBooking} canOperate={canAssign} showRoom={canViewRooms} rooms={rooms} blockedRoomIds={blockedIds}
            assessments={list.assessments} updating={updating} filtered={refined || tab !== "all"} onClear={resetList}
            onSearchAll={(scope === "window" || todayQueue) && query.trim() ? () => { setTodayActive(false); setScope("history"); } : undefined} />}
          {view === "board" && (
            <div className="haven-toolbar-footer">
              <span className="haven-result-count" aria-live="polite">
                Showing {visibleRooms.length} {visibleRooms.length === 1 ? "room" : "rooms"}
              </span>
            </div>
          )}
        </div>
        {view === "board" && workspace === "combined" && canViewRooms && <RoomBoardOps reservations={dailyRows} rooms={rooms} blockedRoomIds={blockedIds} today={today} onOpenFolio={onOpenFolio} onCheckIn={canAssign ? onCheckIn : undefined} error={historyError} loading={historyLoading} onRetry={retryHistory} />}
      </div>
      {activeRoom && <Modal isOpen className="room-task-dialog" size="sm" title={`Room ${activeRoom.number}`} onClose={() => setActiveRoom(null)}
        aside={<><h3>The room now</h3><SideRoom top={`Floor ${activeRoom.floor ?? "—"}`} room={activeRoom.number} line={activeRoom.type} status={roomReason(activeRoom, blockedIds.has(activeRoom.id)) || activeRoom.housekeeping} /></>}>
        <div className="modal-stack">
          <div className="modal-actions">{roomActions(activeRoom).sort((a, b) => Number(!!b.primary) - Number(!!a.primary)).map((action, index) =>
            <ModalAction key={action.label} title={action.label} hint={action.hint} primary={index === 0 && action.primary} onClick={action.onSelect} />)}</div>
        </div>
      </Modal>}

      {arrivalPick && <Modal isOpen className="room-task-dialog" portal title={`Who goes in room ${arrivalPick.number}?`}
        description={`${arrivalPick.type} · Floor ${arrivalPick.floor ?? "—"}. Only arrivals that fit this room are listed.`}
        onClose={() => setArrivalPick(null)}
        aside={<><h3>The guest&apos;s room</h3><SideRoom card top={arrival?.guest_name ?? "Choose a guest"} room={arrivalPick.number} line={arrivalPick.type} />{arrival && <p>{roomCardStayDates(arrival)}</p>}</>}
        closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy}
        footer={<>
          <button type="button" className="btn btn-soft" disabled={busy} onClick={() => setArrivalPick(null)}>Cancel</button>
          <button type="button" className="btn btn-accent" disabled={busy || !arrival} onClick={() => { if (arrival) void assign(arrival, arrivalPick); }}>
            {busy ? "Assigning…" : arrival ? `Check in ${arrival.guest_name ?? "guest"} to ${arrivalPick.number}` : "Choose a guest"}</button>
        </>}>
        <div className="modal-stack">
          {arrivals.length ? <ModalTiles legend="Arrivals that fit" hideLegend columns={1} value={arrivalId} disabled={busy}
            onChange={id => { setArrivalId(id); setAssignError(""); }}
            options={arrivals.map(r => ({ value: r.id, label: r.guest_name ?? r.confirmation_number ?? r.id, hint: roomCardStayDates(r) }))} />
            : <ModalNote title="No one is waiting">No arrival fits this room right now.</ModalNote>}
          {assignError && <ModalNote tone="bad" role="alert">{assignError}</ModalNote>}
        </div>
      </Modal>}

      {dispatchRoom && <Modal isOpen className="room-task-dialog" portal size="sm" title={`What needs cleaning in ${dispatchRoom.number}?`}
        description="Creates an urgent task. Housekeeping marks it done." onClose={() => setDispatchRoom(null)}
        aside={<><h3>What Housekeeping will see</h3><SideTicket to="Housekeeping" level="Urgent" tone="bad" text={recleanReason} empty="Choose a reason" from={`Room ${dispatchRoom.number}`} /></>}
        closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy}
        footer={<>
          <button type="button" className="btn btn-soft" onClick={() => setDispatchRoom(null)} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-accent" disabled={busy} onClick={() => void dispatch(dispatchRoom)}>{busy ? "Sending…" : "Send to Housekeeping"}</button>
        </>}>
        <ModalChips label="Reason" value={recleanReason} disabled={busy} onChange={value => setRecleanReason(value as RecleanReason)}
          options={recleanReasons.map(value => ({ value, label: value }))} />
      </Modal>}
    </section>
    </div>
  );
}
