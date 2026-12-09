"use client";

// Separate visual review surface: sample records only, no hotel API calls.
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, Moon, PanelRight, Search, Sun, X } from "lucide-react";
import RoomCalendar from "@/components/front-desk/room-calendar";
import RoomBoardOps from "@/components/front-desk/room-board-ops";
import { roomBoardState, windowDays, type RackReservation, type RackRoom } from "@/lib/room-rack";
import { reservationOverlapsWindow, reservationPreview } from "@/lib/reservation-workspace";
import "@/components/front-desk/fused-room-rack-panel.css";
import "./booking-calendar-prototype.css";

const today = "2026-12-04";
const rooms: RackRoom[] = [
  { id: "r-201", number: "201", floor: 2, type: "Deluxe King", room_type_color: "ocean", status: "occupied", housekeeping: "clean" },
  { id: "r-202", number: "202", floor: 2, type: "Deluxe King", room_type_color: "ocean", status: "available", housekeeping: "clean" },
  { id: "r-203", number: "203", floor: 2, type: "Deluxe King", room_type_color: "ocean", status: "dirty", housekeeping: "dirty" },
  { id: "r-204", number: "204", floor: 2, type: "Deluxe King", room_type_color: "ocean", status: "available", housekeeping: "clean" },
  { id: "r-301", number: "301", floor: 3, type: "Premier Suite", room_type_color: "sage", status: "occupied", housekeeping: "clean" },
  { id: "r-302", number: "302", floor: 3, type: "Premier Suite", room_type_color: "sage", status: "occupied", housekeeping: "clean" },
  { id: "r-303", number: "303", floor: 3, type: "Premier Suite", room_type_color: "sage", status: "available", housekeeping: "clean" },
  { id: "r-401", number: "401", floor: 4, type: "Courtyard Twin", room_type_color: "sand", status: "available", housekeeping: "clean" },
  { id: "r-402", number: "402", floor: 4, type: "Courtyard Twin", room_type_color: "sand", status: "maintenance", housekeeping: "dirty" },
];
const stays: RackReservation[] = [
  { id: "s-1", confirmation_number: "HVN-2041", guest_name: "Elena Cruz", room_type: "Deluxe King", room_id: "r-201", room_number: "201", check_in: "2026-12-02", check_out: "2026-12-06", status: "checked_in", payment_status: "paid", identity_status: "verified", folio_balance: 0 },
  { id: "s-2", confirmation_number: "HVN-2042", guest_name: "David Lim", room_type: "Deluxe King", room_id: "r-202", room_number: "202", check_in: "2026-12-04", check_out: "2026-12-07", status: "confirmed", payment_status: "paid", identity_status: "verified", folio_balance: 0 },
  { id: "s-3", confirmation_number: "HVN-2043", guest_name: "Mika Santos", room_type: "Deluxe King", room_id: "r-203", room_number: "203", check_in: "2026-12-03", check_out: "2026-12-07", status: "confirmed", payment_status: "partial", identity_status: "verified", folio_balance: 2200 },
  { id: "s-4", confirmation_number: "HVN-2044", guest_name: "Noah Reyes", room_type: "Deluxe King", room_id: "r-204", room_number: "204", check_in: "2026-12-06", check_out: "2026-12-10", status: "confirmed", payment_status: "paid", identity_status: "verified", folio_balance: 0 },
  { id: "s-5", confirmation_number: "HVN-2045", guest_name: "Amara Tan", room_type: "Premier Suite", room_id: "r-301", room_number: "301", check_in: "2026-12-01", check_out: "2026-12-04", status: "checked_in", payment_status: "partial", identity_status: "verified", folio_balance: 1850 },
  { id: "s-6", confirmation_number: "HVN-2046", guest_name: "Isabel Flores", room_type: "Premier Suite", room_id: "r-302", room_number: "302", check_in: "2026-12-03", check_out: "2026-12-05", status: "checked_in", payment_status: "paid", identity_status: "verified", folio_balance: 0 },
  { id: "s-7", confirmation_number: "HVN-2047", guest_name: "Gabriel Chua", room_type: "Premier Suite", room_id: "r-303", room_number: "303", check_in: "2026-12-08", check_out: "2026-12-12", status: "confirmed", payment_status: "paid", identity_status: "verified", folio_balance: 0 },
  { id: "s-8", confirmation_number: "HVN-2048", guest_name: "Sofia Bautista", room_type: "Courtyard Twin", room_id: "r-401", room_number: "401", check_in: "2026-12-05", check_out: "2026-12-09", status: "confirmed", payment_status: "paid", identity_status: "verified", folio_balance: 0 },
  { id: "s-9", confirmation_number: "HVN-2049", guest_name: "Jasper Yu", room_type: "Courtyard Twin", room_id: null, room_number: null, check_in: "2026-12-04", check_out: "2026-12-07", status: "confirmed", payment_status: "partial", identity_status: "unverified", folio_balance: 1450 },
];
const blockedRoomIds = new Set(["r-402"]);
const dayLabel = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDay = (iso: string) => dayLabel.format(new Date(`${iso}T00:00:00Z`));
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export default function BookingCalendarPrototype() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [layout, setLayout] = useState<"focus" | "split">("focus");
  const [from, setFrom] = useState(today);
  const [days, setDays] = useState(7);
  const [floor, setFloor] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<{ kind: "room" | "stay"; id: string } | null>(null);
  const through = windowDays(from, days).at(-1)!;
  const visibleRooms = useMemo(() => rooms.filter(room => (floor === "all" || String(room.floor) === floor)
    && (!search.trim() || `${room.number} ${room.type}`.toLowerCase().includes(search.trim().toLowerCase()))), [floor, search]);
  const visibleIds = useMemo(() => new Set(visibleRooms.map(room => room.id)), [visibleRooms]);
  const visibleStays = useMemo(() => stays.filter(stay => reservationOverlapsWindow(stay, from, through)
    && (!stay.room_id || visibleIds.has(stay.room_id))), [from, through, visibleIds]);
  const attentionCount = stays.filter(stay => reservationPreview(stay, rooms, blockedRoomIds, today).length
    && ((["pending", "confirmed"].includes(stay.status) && stay.check_in <= today)
      || (stay.status === "checked_in" && stay.check_out <= today))).length;
  const selectedStay = selected?.kind === "stay" ? stays.find(stay => stay.id === selected.id) : null;
  const selectedRoom = selected?.kind === "room" ? rooms.find(room => room.id === selected.id) : null;
  const selectedIssues = selectedStay ? reservationPreview(selectedStay, rooms, blockedRoomIds, today) : [];

  const attention = <RoomBoardOps reservations={stays} rooms={rooms} blockedRoomIds={blockedRoomIds} today={today}
    onOpenFolio={id => setSelected({ kind: "stay", id })} onCheckIn={id => setSelected({ kind: "stay", id })}
    error="" loading={false} onRetry={() => {}} />;

  return <div className="bcp-shell" data-theme={theme}>
    <aside className="bcp-nav" aria-label="Prototype navigation">
      <div className="bcp-brand"><span className="bcp-brand-mark">H</span><span><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></span></div>
      <p className="bcp-nav-heading">Front Office</p>
      <div className="bcp-nav-item"><LayoutGrid size={17} /> Room Management</div>
      <div className="bcp-nav-item is-current"><CalendarDays size={17} /> Bookings</div>
      <p className="bcp-nav-foot">Design preview<br />Sample stays only</p>
    </aside>
    <div className="bcp-content">
      <div className="bcp-topbar"><span>Reservations <span aria-hidden="true">/</span> Booking calendar</span><div><span className="bcp-sample">Prototype · sample data</span><button type="button" className="bcp-icon-button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>{theme === "light" ? <Moon size={17} /> : <Sun size={17} />}</button></div></div>
      <main className="bcp-main">
        <header className="bcp-page-heading"><div><h1>Booking calendar</h1><p>See assigned stays by room, then resolve today’s exceptions.</p></div><a href="/manager_dashboard"><ArrowLeft size={15} /> Back to Bookings</a></header>
        <div className="bcp-summary" aria-label="Sample calendar summary"><div><strong>{rooms.length}</strong><span>Rooms shown in property</span></div><div><strong>{stays.filter(stay => stay.status === "checked_in").length}</strong><span>In-house stays</span></div><div><strong>{attentionCount}</strong><span>Need attention</span></div><div><strong>{stays.filter(stay => stay.status === "confirmed" && stay.check_in === today).length}</strong><span>Arrivals today</span></div></div>
        <section className="bcp-workspace" aria-label="Calendar layout options">
          <div className="bcp-workspace-head"><div><h2>Room timeline</h2><p>Compare how the calendar and the attention queue share the workspace.</p></div><div className="bcp-layout-switch" role="group" aria-label="Calendar layout option"><button type="button" aria-pressed={layout === "focus"} onClick={() => setLayout("focus")}><LayoutGrid size={15} /> Calendar focus</button><button type="button" aria-pressed={layout === "split"} onClick={() => setLayout("split")}><PanelRight size={15} /> Side panel</button></div></div>
          <div className="bcp-controls"><div className="bcp-date-controls"><button type="button" aria-label="Previous dates" onClick={() => setFrom(shift(from, -days))}><ChevronLeft size={18} /></button><strong>{formatDay(from)} – {formatDay(through)}</strong><button type="button" aria-label="Next dates" onClick={() => setFrom(shift(from, days))}><ChevronRight size={18} /></button><button type="button" className="bcp-today" onClick={() => setFrom(today)}>Today</button></div><div className="bcp-filters"><label><Search size={16} /><span className="sr-only">Search rooms</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search room or type" /></label><label className="bcp-select-label"><span className="sr-only">Filter by floor</span><select value={floor} onChange={event => setFloor(event.target.value)}><option value="all">All floors</option><option value="2">Floor 2</option><option value="3">Floor 3</option><option value="4">Floor 4</option></select></label><div className="bcp-days" role="group" aria-label="Calendar window"><button type="button" aria-pressed={days === 7} onClick={() => setDays(7)}>7 days</button><button type="button" aria-pressed={days === 14} onClick={() => setDays(14)}>14 days</button></div></div></div>
          <div className={`bcp-layout bcp-layout-${layout} room-rack`}>
            <div className="bcp-calendar-side">
              {layout === "focus" && attention}
              <div className="bcp-calendar-panel"><div className="bcp-calendar-legend"><span><i className="bcp-key bcp-key-inhouse" /> In-house</span><span><i className="bcp-key bcp-key-confirmed" /> Confirmed</span><span><i className="bcp-key bcp-key-today" /> Today</span><small>Stay bars exclude checkout day</small></div><RoomCalendar rooms={visibleRooms} reservations={visibleStays} from={from} days={days} today={today} blockedRoomIds={blockedRoomIds} onSelectRoom={room => setSelected({ kind: "room", id: room.id })} onOpenReservation={id => setSelected({ kind: "stay", id })} /></div>
            </div>
            {layout === "split" && attention}
          </div>
        </section>
        {selected && <aside className="bcp-selection" aria-label="Selected sample record"><div><span>Sample record</span><button type="button" onClick={() => setSelected(null)} aria-label="Close sample record"><X size={18} /></button></div>{selectedStay ? <><h2>{selectedStay.guest_name}</h2><p>{selectedStay.confirmation_number} · {selectedStay.room_number ? `Room ${selectedStay.room_number}` : "Room unassigned"} · {selectedStay.room_type}</p><dl><div><dt>Stay</dt><dd>{formatDay(selectedStay.check_in)} – {formatDay(selectedStay.check_out)}</dd></div><div><dt>Status</dt><dd>{selectedStay.status.replaceAll("_", " ")}</dd></div><div><dt>Review</dt><dd>{selectedIssues[0] ?? "No immediate issue in this sample"}</dd></div></dl></> : selectedRoom ? <><h2>Room {selectedRoom.number}</h2><p>{selectedRoom.type} · Floor {selectedRoom.floor}</p><p>Current condition: {roomBoardState(selectedRoom, stays, today, blockedRoomIds).state.replaceAll("_", " ")}</p></> : null}<p className="bcp-selection-note"><ArrowUpRight size={14} /> This preview does not change live hotel records.</p></aside>}
      </main>
    </div>
  </div>;
}
