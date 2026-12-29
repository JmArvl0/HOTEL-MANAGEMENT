// @vitest-environment jsdom
// Render-layer tests for the Board: type grouping, card states, the
// room action sheet, assign-picker RPC call, dirty-cell dispatch dialog, and
// folio routing. The rack hook is stubbed — no network, no mutation.
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import FrontOfficeRack from "./fused-room-rack-panel";
import * as hook from "@/hooks/use-front-office-rack";
import { inReservationQueue, reservationOverlapsWindow, reservationQueues, type ReservationQueue } from "@/lib/reservation-workspace";

vi.mock("@/hooks/use-front-office-rack", () => ({
  useFrontOfficeRack: vi.fn(),
}));

const rooms = [
  { id: "RM-101", number: "101", floor: 1, wing: null, type: "Deluxe King", room_type_color: "ocean", status: "available", housekeeping: "clean" },
  { id: "RM-102", number: "102", floor: 1, wing: null, type: "Deluxe King", status: "dirty", housekeeping: "dirty" },
  { id: "RM-103", number: "103", floor: 1, wing: null, type: "Deluxe King", status: "maintenance", housekeeping: "dirty" },
  { id: "RM-104", number: "104", floor: 1, wing: null, type: "Deluxe King", status: "available", housekeeping: "clean" },
];
const reservations = [
  {
    id: "RSV-A", confirmation_number: "HVN-1", guest_name: "Reyes", room_type: "Deluxe King",
    room_id: null, room_number: null, check_in: "2026-09-22", check_out: "2026-09-24",
    status: "confirmed", payment_status: "partial", identity_status: "verified", folio_balance: 0,
  },
  {
    id: "RSV-B", confirmation_number: "HVN-2", guest_name: "Cruz", room_type: "Deluxe King",
    room_id: "RM-101", room_number: "101", check_in: "2026-09-24", check_out: "2026-09-26",
    status: "checked_in", payment_status: "paid", identity_status: "verified", folio_balance: 0,
  },
];

function bookingResponse(url: string, rows = reservations) {
  if (!url.startsWith("/api/staff/bookings?")) return Response.json({ data: {} });
  const params = new URL(url, "https://hotel.example.invalid").searchParams;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const queue = (params.get("queue") ?? "all") as ReservationQueue;
  const scope = params.get("scope");
  const search = params.get("search")?.toLowerCase() ?? "";
  const closed = params.get("closed") ?? "all";
  const base = scope === "history" ? rows : scope === "board" ? [] : rows.filter(row => reservationOverlapsWindow(row, params.get("from")!, params.get("through")!));
  const filtered = base.filter(row => inReservationQueue(row, queue, today)
    && (queue !== "closed" || closed === "all" || row.status === closed)
    && `${row.guest_name} ${row.confirmation_number} ${row.room_number ?? ""} ${row.id}`.toLowerCase().includes(search));
  const page = Number(params.get("page"));
  return Response.json({ data: {
    rows: filtered.slice((page - 1) * 10, page * 10), total: filtered.length, page,
    counts: Object.fromEntries(reservationQueues.map(queue => [queue.value, base.filter(row => inReservationQueue(row, queue.value, today)).length])),
    daily: rows.filter(row => inReservationQueue(row, "arrivals", today) || inReservationQueue(row, "in_house", today)),
  } });
}

function stubRack(rows = reservations) {
  vi.mocked(hook.useFrontOfficeRack).mockReturnValue({
    from: "2026-09-22",
    days: 7,
    setDays: vi.fn(),
    setFrom: vi.fn(),
    shift: vi.fn(),
    goToday: vi.fn(),
    snapshot: { from: "2026-09-22", days: 7, rooms, reservations: rows },
    loading: false,
    error: "",
    reload: vi.fn(async () => {}),
  });
}

beforeEach(() => {
  stubRack();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => bookingResponse(url)));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function renderRack(role: "front_desk" | "manager" | "owner" = "front_desk") {
  const props = {
    role,
    onOpenFolio: vi.fn(),
    onCheckIn: vi.fn(),
    onViewRoom: vi.fn(),
    onNewReservation: vi.fn(),
    onCheckOut: vi.fn(),
    onScan: vi.fn(),
    notify: vi.fn(),
  };
  render(<FrontOfficeRack {...props} />);
  return props;
}

describe("FrontOfficeRack", () => {
  it("opens the cleaning tasks from Room Management and counts the open ones", () => {
    const open = vi.fn();
    const rack = (workspace: "rooms" | "reservations", tasks?: number) => <FrontOfficeRack role="front_desk" workspace={workspace} housekeeping={{ open, tasks }}
      onOpenFolio={vi.fn()} onCheckIn={vi.fn()} onViewRoom={vi.fn()} onNewReservation={vi.fn()} onCheckOut={vi.fn()} />;
    const { rerender } = render(rack("rooms", 4));
    fireEvent.click(screen.getByRole("button", { name: "Housekeeping, 4 open tasks" }));
    expect(open).toHaveBeenCalledOnce();
    rerender(rack("rooms", 0));
    expect(screen.getByRole("button", { name: "Housekeeping" })).toBeTruthy();
    rerender(rack("reservations", 4));
    expect(screen.queryByRole("button", { name: /^Housekeeping/ })).toBeNull();
  });

  it("opens daily Billing from the Front Desk rail and selects a folio without opening a reservation", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    const daily = [
      { ...reservations[1], check_out: today, folio_balance: 1750.5, folio_credit: 0 },
      { ...reservations[0], check_in: today, check_out: "2099-09-25", folio_balance: 950, folio_credit: 0 },
      { ...reservations[1], id: "RSV-C", guest_name: "Lim", check_out: today, folio_balance: 0, folio_credit: 620 },
    ];
    const fetchRows = vi.fn(async (url: string) => url.includes("billing=1")
      ? Response.json({ data: { rows: [], daily, total: 0, counts: {} } })
      : bookingResponse(url));
    vi.stubGlobal("fetch", fetchRows);
    const change = vi.fn(), cash = vi.fn(), select = vi.fn();
    const props = { role: "front_desk" as const, workspace: "reservations" as const, onOpenFolio: vi.fn(), onCheckIn: vi.fn(), onOpenReservation: vi.fn() };
    const screenAt = (active: boolean, selected?: string) => <FrontOfficeRack {...props}
      billing={{ active, change, cash, drawerOpen: true }} desk={{ selected, select, content: selected && <strong>Selected daily bill</strong> }} />;
    const rack = render(screenAt(false));
    await screen.findByRole("region", { name: "Bookings" });
    const rail = () => within(screen.getByRole("group", { name: "Bookings view" }));
    expect(fetchRows.mock.calls.some(([url]) => url.includes("billing=1"))).toBe(false);
    fireEvent.click(rail().getByRole("button", { name: "Billing" }));
    expect(change).toHaveBeenCalledWith(true);
    rack.rerender(screenAt(true));
    const summary = within(await screen.findByRole("region", { name: "Financial overview" }));
    expect(fetchRows.mock.calls.some(([url]) => {
      const params = new URL(url, "https://hotel.example.invalid").searchParams;
      return params.get("billing") === "1" && params.get("scope") === "board";
    })).toBe(true);
    expect(rail().getByRole("button", { name: "Billing" }).getAttribute("aria-pressed")).toBe("true");
    // An arrival's balance belongs on the row, not in the in-house amount to collect.
    expect(summary.getByRole("button", { name: /To collect/ }).textContent).toContain("₱1,750.50");
    expect(summary.getByRole("button", { name: /Guest credit/ }).textContent).toContain("₱620.00");
    expect(screen.getByRole("button", { name: /Reyes/ }).textContent).toContain("₱950");
    fireEvent.click(screen.getByRole("button", { name: /Lim/ }));
    expect(select).toHaveBeenLastCalledWith("RSV-C");
    rack.rerender(screenAt(true, "RSV-C"));
    expect(within(screen.getByRole("region", { name: "Selected folio" })).getByText("Selected daily bill")).toBeTruthy();
    expect(props.onOpenReservation).not.toHaveBeenCalled();
    expect(props.onOpenFolio).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Cash drawer.*Open/ }));
    expect(cash).toHaveBeenCalledOnce();
    fireEvent.click(rail().getByRole("button", { name: "Desk" }));
    expect(change).toHaveBeenLastCalledWith(false);
  });

  it("keeps unavailable balances distinct from settled bills and retries the failed daily and selected reads", async () => {
    const select = vi.fn();
    const daily = [{ ...reservations[1], folio_balance: null, folio_credit: null }];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { rows: [], daily, total: 0, counts: {} } }))
      .mockResolvedValueOnce(Response.json({ error: "Unavailable" }, { status: 503 })));
    render(<FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()}
      billing={{ active: true, change: vi.fn() }} desk={{ selected: "RSV-B", select, content: null, error: true }} />);
    const failed = await screen.findByRole("alert");
    expect(failed.textContent).toContain("Balances unavailable");
    expect(screen.queryByRole("region", { name: "Financial overview" })).toBeNull();
    fireEvent.click(within(failed).getByRole("button", { name: "Retry" }));
    const summary = within(await screen.findByRole("region", { name: "Financial overview" }));
    expect(summary.getByRole("button", { name: /To collect/ }).textContent).toContain("Unavailable");
    expect(summary.getByRole("button", { name: /Guest credit/ }).textContent).toContain("Unavailable");
    expect(screen.getByRole("button", { name: /Cruz.*Unavailable/ }).textContent).not.toContain("₱0");
    select.mockClear();
    const selected = within(screen.getByRole("region", { name: "Selected folio" }));
    expect(selected.getByRole("alert").textContent).toContain("Unable to load this folio");
    fireEvent.click(selected.getByRole("button", { name: "Retry" }));
    expect(select).toHaveBeenCalledWith("RSV-B");
  });

  it("routes Manager Billing through the parent without requesting the Front Desk daily queue", async () => {
    const change = vi.fn(), fetchRows = vi.fn(async (url: string) => bookingResponse(url));
    vi.stubGlobal("fetch", fetchRows);
    const rack = (active: boolean) => <FrontOfficeRack role="manager" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()}
      billing={{ active, change }} desk={{ select: vi.fn(), content: null }} />;
    const view = render(rack(false));
    await screen.findByRole("region", { name: "Bookings" });
    fireEvent.click(within(screen.getByRole("group", { name: "Bookings view" })).getByRole("button", { name: "Billing" }));
    expect(change).toHaveBeenCalledWith(true);
    view.rerender(rack(true));
    await waitFor(() => expect(fetchRows).toHaveBeenCalled());
    expect(fetchRows.mock.calls.some(([url]) => url.includes("billing=1"))).toBe(false);
    expect(screen.queryByRole("region", { name: "Financial overview" })).toBeNull();
    expect(screen.getByRole("button", { name: "Billing" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("shows the shared Bookings Desk and calendar to Manager without Front Desk actions", async () => {
    const create = vi.fn();
    const checkout = vi.fn();
    const view = render(<FrontOfficeRack role="manager" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} onNewReservation={create} onWalkIn={create} onCheckOut={checkout} />);
    expect(screen.getByRole("group", { name: "Bookings view" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Calendar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New booking" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Walk-in" })).toBeNull();
    await screen.findByRole("region", { name: "Bookings" });
    fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    expect(screen.getByRole("group", { name: "Calendar date navigation" })).toBeTruthy();
    view.unmount();
    expect(create).not.toHaveBeenCalled();
    expect(checkout).not.toHaveBeenCalled();
  });

  it("shows Accounting the shared booking list without room data or operational actions", async () => {
    render(<FrontOfficeRack role="accounting" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Calendar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New booking" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Walk-in" })).toBeNull();
    await screen.findByRole("region", { name: "Bookings" });
    expect(screen.queryByRole("region", { name: "Room reservations" })).toBeNull();
  });

  it("refreshes full reservation history after a folio mutation without losing the selected view", async () => {
    let closed = false;
    const pastStay = { ...reservations[0], check_in: "2026-09-01", check_out: "2026-09-03" };
    const fetchHistory = vi.fn(async (...[url]: [string, RequestInit?]) => bookingResponse(url, [{ ...pastStay, status: closed ? "no_show" : "confirmed" }]));
    vi.stubGlobal("fetch", fetchHistory);
    const props = { role: "front_desk" as const, onOpenFolio: vi.fn(), onCheckIn: vi.fn(), workspace: "reservations" as const, initialView: "all" as const, initialTab: "all" as const };
    const view = render(<FrontOfficeRack {...props} refreshVersion={0} />);
    await screen.findByText("No bookings match");
    fireEvent.click(screen.getByRole("button", { name: "Booking date scope" }));
    fireEvent.click(screen.getByRole("option", { name: "Full history · all dates" }));
    const list = () => within(screen.getByRole("region", { name: "Bookings" }));
    await waitFor(() => expect(list().getByRole("button", { name: "Reyes" })).toBeTruthy());
    closed = true;
    view.rerender(<FrontOfficeRack {...props} refreshVersion={1} />);
    await waitFor(() => expect(list().getAllByText("No Show")).toHaveLength(1));
    expect(list().getByRole("button", { name: "Reyes" }).getAttribute("aria-describedby")).toBe("stay-RSV-A");
    expect(screen.getByText("Full booking history · All dates")).toBeTruthy();
    expect(fetchHistory.mock.calls.filter(([url]) => url.includes("scope=history"))).toHaveLength(2);
  });
  it("finds a full booking reference whatever dates are selected, and offers the full history otherwise", async () => {
    const past = { ...reservations[0], confirmation_number: "HVN-260901-0A1B2C", check_in: "2026-09-01", check_out: "2026-09-03" };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => bookingResponse(url, [past])));
    render(<FrontOfficeRack role="front_desk" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} workspace="reservations" initialView="all" initialTab="all" />);
    const search = (value: string) => fireEvent.change(screen.getByRole("searchbox", { name: "Search bookings" }), { target: { value } });
    search("hvn-260901-0a1b2c");
    await within(await screen.findByRole("region", { name: "Bookings" })).findByRole("button", { name: /More actions for Reyes · HVN-260901-0A1B2C/ });
    search("0A1B2C");
    fireEvent.click(await screen.findByRole("button", { name: "Search full history" }));
    await within(await screen.findByRole("region", { name: "Bookings" })).findByRole("button", { name: /More actions for Reyes · HVN-260901-0A1B2C/ });
  });
  it("groups rooms by live type and renders card states with guests", () => {
    renderRack();
    const group = screen.getByRole("listitem", { name: "Deluxe King, 4 rooms" });
    expect(within(group).getAllByText("Deluxe King", { exact: true })).toHaveLength(5);
    const occupiedRoom = within(screen.getByRole("heading", { name: "Room 101" }).closest("article")!);
    expect(occupiedRoom.getByText("Deluxe King", { exact: true }).classList.contains("rt-ocean")).toBe(true);
    const unconfiguredRoom = within(screen.getByRole("heading", { name: "Room 102" }).closest("article")!);
    expect(unconfiguredRoom.getByText("Deluxe King", { exact: true }).classList.contains("room-type")).toBe(true);
    expect(unconfiguredRoom.getByText("Deluxe King", { exact: true }).classList.contains("rt-ocean")).toBe(false);
    expect(screen.getByText(/1 occupied/)).toBeTruthy();
    expect(screen.getByText("Room 101")).toBeTruthy();
    expect(screen.getAllByText("Floor 1").length).toBe(3);
    expect(screen.getByText("Floor 1 · Maintenance")).toBeTruthy();
    expect(screen.getByText("Cruz")).toBeTruthy();
    expect(screen.getByText(/Sep 24\s*–\s*26, 2026/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Room 101, floor 1, Occupied, housekeeping Clean/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Room 102, floor 1, Turnover due, housekeeping Dirty/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Room 103, floor 1, Out of service, housekeeping Dirty/ })).toBeTruthy();
    const readyRoom = within(screen.getByRole("heading", { name: "Room 104" }).closest("article")!);
    expect(readyRoom.getByText("Ready for check-in")).toBeTruthy();
    expect(screen.getAllByText("Ready for check-in")).toHaveLength(1);
    expect(screen.queryByText("No guest assigned")).toBeNull();
    expect(screen.queryByText("No active reservation")).toBeNull();
    expect(screen.getByText("Rooms ready")).toBeTruthy();
  });

  describe("Room Rack priorities", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-09-22T01:00:00+08:00"));
    });
    afterEach(() => { vi.useRealTimers(); });

    it("keeps the blocker readable and the entire attention button actionable for a due arrival", () => {
      const onViewRoom = vi.fn();
      stubRack([{ ...reservations[0], room_id: "RM-102", room_number: "102" }]);
      render(<FrontOfficeRack role="front_desk" workspace="rooms" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} onViewRoom={onViewRoom} />);
      const attention = within(screen.getByRole("region", { name: "Rooms needing attention" }));
      expect(attention.getByText("1 arrival due")).toBeTruthy();
      const due = attention.getByRole("button", { name: /Room 102.*Dirty/i });
      expect(due.dataset.tone).toBe("due");
      expect(due.getAttribute("aria-haspopup")).toBe("dialog");
      expect(screen.getByRole("button", { name: /Room 103,.*Out of service/i })).toBeTruthy();
      fireEvent.click(due);
      expect(onViewRoom).toHaveBeenCalledWith(expect.objectContaining({ id: "RM-102" }), expect.any(Array));
      fireEvent.click(screen.getByRole("button", { name: /Needs attention.*2/ }));
      expect(screen.queryByRole("heading", { name: "Room 101" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /^All rooms/ }));
      expect(screen.getByRole("heading", { name: "Room 101" })).toBeTruthy();
    });

    it("emphasizes only a ready check-in and leaves routine card actions neutral", () => {
      const onCheckIn = vi.fn();
      stubRack([{ ...reservations[0], room_id: "RM-104", room_number: "104" }, { ...reservations[1], check_in: "2026-09-21" }]);
      render(<FrontOfficeRack role="front_desk" workspace="rooms" onOpenFolio={vi.fn()} onCheckIn={onCheckIn} onCheckOut={vi.fn()} />);
      const checkIn = screen.getByRole("button", { name: "Check in guest · Room 104" });
      expect(checkIn.dataset.action).toBe("check-in");
      expect(screen.getByRole("button", { name: "View folio · Room 101" }).dataset.action).toBeUndefined();
      expect(screen.getByRole("button", { name: "Review turnover · Room 102" }).dataset.action).toBeUndefined();
      fireEvent.click(checkIn);
      expect(onCheckIn).toHaveBeenCalledWith(reservations[0].id);
    });

    it("offers checkout for today's in-house departure even when another guest is arriving in the same room", () => {
      const departing = { ...reservations[1], check_in: "2026-09-20", check_out: "2026-09-22" };
      const arriving = { ...reservations[0], room_id: "RM-101", room_number: "101" };
      stubRack([arriving, departing]);
      const onCheckOut = vi.fn();
      render(<FrontOfficeRack role="front_desk" workspace="rooms" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} onCheckOut={onCheckOut} />);
      const room = within(screen.getByRole("heading", { name: "Room 101" }).closest("article")!);
      expect(room.getByText("Checkout due")).toBeTruthy();
      const checkout = room.getByRole("button", { name: "Check out guest · Room 101" });
      expect(checkout.dataset.action).toBe("check-out");
      fireEvent.click(checkout);
      expect(onCheckOut).toHaveBeenCalledWith(expect.objectContaining({ id: departing.id }));
    });
  });

  it("lands on the deep-linked rack tab from overview shortcuts", () => {
    render(<FrontOfficeRack role="front_desk" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} onViewRoom={vi.fn()} initialView="departures" initialTab="departures" />);
    expect(screen.getByRole("button", { name: "Desk" }).getAttribute("aria-pressed")).toBe("true");
    const queues = screen.getByRole("group", { name: "Booking queue" });
    expect(within(queues).getByRole("button", { name: /^Departures/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens room details directly on card click with folio actions attached", () => {
    const props = renderRack();
    fireEvent.click(screen.getByRole("button", { name: /Room 101, floor 1, Occupied/ }));
    expect(props.onViewRoom).toHaveBeenCalledWith(expect.objectContaining({ id: "RM-101" }), expect.any(Array));
    expect(screen.queryByText("View room details")).toBeNull();
  });

  it("routes the in-house stay to the folio from the attached detail actions", () => {
    const props = renderRack();
    fireEvent.click(screen.getByRole("button", { name: /Room 101, floor 1, Occupied/ }));
    const actions = props.onViewRoom.mock.calls[0][1] as { label: string; onSelect: () => void }[];
    actions.find((a) => a.label === "View folio")!.onSelect();
    expect(props.onOpenFolio).toHaveBeenCalledWith("RSV-B");
  });

  it("opens the existing role-scoped actions from the card menu", () => {
    const props = renderRack();
    fireEvent.click(screen.getByRole("button", { name: "Room 101 actions" }));
    const dialog = screen.getByRole("dialog", { name: /Room 101.*Occupied/ });
    fireEvent.click(within(dialog).getByRole("button", { name: /View folio/ }));
    expect(props.onOpenFolio).toHaveBeenCalledWith("RSV-B");
    expect(props.onViewRoom).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the linked stay on a dirty room and keeps its existing action gates", () => {
    stubRack([...reservations, {
      ...reservations[0], id: "RSV-C", room_id: "RM-102", room_number: "102",
      check_in: "2099-12-31", check_out: "2100-01-02",
    }]);
    renderRack();
    const card = within(screen.getByRole("heading", { name: "Room 102" }).closest("article")!);
    expect(card.getByText("Reyes")).toBeTruthy();
    expect(card.getByText(/Dec 31, 2099\s*–\s*Jan 2, 2100/)).toBeTruthy();
    fireEvent.click(card.getByRole("button", { name: "Room 102 actions" }));
    const dialog = within(screen.getByRole("dialog", { name: /Room 102.*Turnover due/ }));
    expect(dialog.getByRole("button", { name: /^Dispatch reclean/ })).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /^Check in guest/ })).toBeNull();
  });

  it("routes dirty cards to dispatch and posts the reclean task", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    const props = renderRack();
    fireEvent.click(screen.getByRole("button", { name: /Room 102, floor 1, Turnover due/ }));
    const actions = props.onViewRoom.mock.calls[0][1] as { label: string; onSelect: () => void }[];
    act(() => { actions.find((a) => a.label === "Dispatch reclean")!.onSelect(); });
    expect(screen.getByText("What needs cleaning in 102?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bathroom" }));
    fireEvent.click(screen.getByRole("button", { name: "Send to Housekeeping" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/front-desk/rooms/RM-102/reclean",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "Bathroom" }) })
    ));
    vi.unstubAllGlobals();
  });

  it("does not offer an empty assignment picker or check-in for a future stay", () => {
    stubRack([{ ...reservations[0], room_type: "Suite" }, { ...reservations[0], id: "FUTURE", room_id: "RM-101", room_number: "101", check_in: "2099-10-22", check_out: "2099-10-24" }]);
    renderRack();
    fireEvent.click(screen.getByRole("button", { name: "Room 104 actions" }));
    expect(screen.queryByText("Assign arrival…")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Room 104 actions" }));
    fireEvent.click(screen.getByRole("button", { name: "Room 101 actions" }));
    expect(screen.queryByText("Check in guest")).toBeNull();
    expect(screen.getByRole("button", { name: "View reservation · Room 101" })).toBeTruthy();
  });

  it("offers no assign action on a dirty room", () => {
    const props = renderRack();
    fireEvent.click(screen.getByRole("button", { name: /Room 102, floor 1, Turnover due/ }));
    const actions = props.onViewRoom.mock.calls[0][1] as { label: string }[];
    expect(actions.some((a) => a.label === "Assign arrival…")).toBe(false);
  });

  it("uses the standard confirm dialog for assign with kit buttons", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    const props = renderRack();
    fireEvent.click(screen.getByRole("button", { name: /Room 104, floor 1, Available, housekeeping Clean/ }));
    const actions = props.onViewRoom.mock.calls[0][1] as { label: string; onSelect: () => void }[];
    act(() => { actions.find((a) => a.label === "Assign arrival…")!.onSelect(); });
    const dialog = screen.getByRole("dialog", { name: "Who goes in room 104?" });
    expect((within(dialog).getByRole("radio", { name: /Reyes/ }) as HTMLInputElement).checked).toBe(true);
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    const confirm = within(dialog).getByRole("button", { name: /^Check in .*Reyes.* to 104$/ });
    expect(cancel.className).toContain("btn-soft");
    expect(confirm.className).toContain("btn-accent");
    fireEvent.click(confirm);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/front-desk/reservations/RSV-A/assign",
      expect.objectContaining({ method: "POST" })
    ));
    expect(props.onCheckIn).toHaveBeenCalledWith("RSV-A");
    vi.unstubAllGlobals();
  });

  it("uses the standard footer buttons for dispatch reclean", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    const props = renderRack();
    fireEvent.click(screen.getByRole("button", { name: /Room 102, floor 1, Turnover due/ }));
    const actions = props.onViewRoom.mock.calls[0][1] as { label: string; onSelect: () => void }[];
    act(() => { actions.find((a) => a.label === "Dispatch reclean")!.onSelect(); });
    const dialog = screen.getByRole("dialog", { name: "What needs cleaning in 102?" });
    expect(within(dialog).getByText("Creates an urgent task. Housekeeping marks it done.")).toBeTruthy();
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    const confirm = within(dialog).getByRole("button", { name: "Send to Housekeeping" });
    expect(cancel.className).toContain("btn-soft");
    expect(confirm.className).toContain("btn-accent");
    fireEvent.click(confirm);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/front-desk/rooms/RM-102/reclean",
      expect.objectContaining({ method: "POST" })
    ));
    vi.unstubAllGlobals();
  });

  it("keeps manager read-only on assignment with a friendly notice", () => {
    const props = renderRack("manager");
    fireEvent.click(screen.getByRole("button", { name: /Room 104, floor 1, Available, housekeeping Clean/ }));
    const actions = props.onViewRoom.mock.calls[0][1] as { label: string; onSelect: () => void }[];
    expect(actions.some((a) => a.label === "Assign arrival…")).toBe(false);
    expect(actions.some((a) => a.label === "Check in guest")).toBe(false);
    actions.find((a) => a.label === "Assignment is Front Desk only")!.onSelect();
    expect(screen.queryByText(/Front Desk operations/)).toBeNull();
  });

  it("sends notices to the toast stack with tones, not inline text", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const props = renderRack("manager");
    fireEvent.click(screen.getByRole("button", { name: /Room 104, floor 1, Available, housekeeping Clean/ }));
      const actions = props.onViewRoom.mock.calls[0][1] as { label: string; onSelect: () => void }[];
      actions.find((a) => a.label === "Assignment is Front Desk only")!.onSelect();
      expect(props.notify).toHaveBeenCalledWith(expect.stringMatching(/Front Desk operations/), "info");
      expect(document.querySelector(".rack-notice")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back to inline text when unwired", () => {
    render(<FrontOfficeRack role="manager" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Room 104, floor 1, Available, housekeeping Clean/ }));
    fireEvent.click(screen.getByText("Assignment is Front Desk only"));
    expect(screen.getByText(/Front Desk operations/)).toBeTruthy();
  });

  it("keeps custom dates alongside the quick calendar windows", () => {
    render(<FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} onViewRoom={vi.fn()} onNewReservation={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    const trigger = screen.getByRole("button", { name: /Stay window, currently/ });
    expect(trigger.textContent).toContain("09/22");
    fireEvent.click(screen.getByRole("button", { name: "14 days" }));
    expect(vi.mocked(hook.useFrontOfficeRack).mock.results.at(-1)?.value.setDays).toHaveBeenCalledWith(14);
    expect(screen.getByRole("button", { name: "Today" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Previous period" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next period" })).toBeNull();
    expect(screen.queryByText("Room Type")).toBeNull();
    expect(screen.queryByText("Start date")).toBeNull();
    fireEvent.click(trigger);
    const fromInput = screen.getByLabelText("From") as HTMLInputElement;
    const toInput = screen.getByLabelText("To") as HTMLInputElement;
    expect(fromInput.type).toBe("date");
    expect(toInput.type).toBe("date");
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
    nativeSetter!.call(toInput, "2026-09-24");
    fireEvent.input(toInput);
    const calls = vi.mocked(hook.useFrontOfficeRack).mock.results;
    expect(calls.at(-1)?.value.setFrom).toHaveBeenCalledWith("2026-09-22");
    expect(calls.at(-1)?.value.setDays).toHaveBeenCalledWith(3);
  });

  it("opens Bookings in Desk view and preserves the queue and search after a calendar visit", async () => {
    render(<FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    const views = within(screen.getByRole("group", { name: "Bookings view" }));
    expect(views.getByRole("button", { name: "Desk" }).getAttribute("aria-pressed")).toBe("true");
    await screen.findByRole("region", { name: "Bookings" });
    fireEvent.click(within(screen.getByRole("group", { name: "Booking queue" })).getByRole("button", { name: /In-house/ }));
    fireEvent.change(screen.getByLabelText("Search bookings"), { target: { value: "Cruz" } });
    fireEvent.click(views.getByRole("button", { name: "Calendar" }));
    fireEvent.click(views.getByRole("button", { name: "Desk" }));
    expect((screen.getByLabelText("Search bookings") as HTMLInputElement).value).toBe("Cruz");
    expect(within(screen.getByRole("group", { name: "Booking queue" })).getByRole("button", { name: /In-house/ }).getAttribute("aria-pressed")).toBe("true");
    expect(within(await screen.findByRole("region", { name: "Bookings" })).getByText("Cruz")).toBeTruthy();
  });

  describe("Booking Desk", () => {
    it("routes the guest, folio and departure review separately without releasing a room", async () => {
      const props = { onOpenReservation: vi.fn(), onOpenFolio: vi.fn(), onCheckIn: vi.fn(), onCheckOut: vi.fn() };
      render(<FrontOfficeRack role="front_desk" workspace="reservations" {...props} />);
      const table = within(await screen.findByRole("region", { name: "Bookings" }));
      fireEvent.click(table.getByRole("button", { name: "Cruz" }));
      expect(props.onOpenReservation).toHaveBeenCalledWith("RSV-B");
      fireEvent.click(table.getByRole("button", { name: /More actions for Cruz/ }));
      fireEvent.click(within(screen.getByRole("dialog", { name: /Actions for Cruz/ })).getByRole("button", { name: "Review checkout" }));
      expect(props.onCheckOut).toHaveBeenCalledWith(expect.objectContaining({ id: "RSV-B" }));
      expect(props.onOpenFolio).not.toHaveBeenCalled();
      const menu = table.getByRole("button", { name: /More actions for Cruz/ });
      fireEvent.click(menu);
      fireEvent.click(within(screen.getByRole("dialog", { name: /Actions for Cruz/ })).getByRole("button", { name: "View folio" }));
      expect(props.onOpenFolio).toHaveBeenCalledWith("RSV-B");
      expect(document.activeElement).toBe(menu);
      expect(props.onCheckIn).not.toHaveBeenCalled();
    });

    it("preserves search through summary navigation, restores the window and removes advanced filters independently", async () => {
      const requests = vi.fn(async (url: string) => bookingResponse(url));
      vi.stubGlobal("fetch", requests);
      render(<FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
      await screen.findByRole("region", { name: "Bookings" });
      const search = screen.getByRole("searchbox") as HTMLInputElement;
      fireEvent.change(search, { target: { value: "Cruz" } });
      await waitFor(() => expect(requests.mock.calls.some(([url]) => url.includes("search=Cruz"))).toBe(true));
      fireEvent.click(within(screen.getByRole("group", { name: "Booking queue" })).getByRole("button", { name: /^In-house/ }));
      expect(search.value).toBe("Cruz");
      await waitFor(() => expect(requests.mock.calls.some(([url]) => url.includes("scope=history") && url.includes("queue=in_house") && url.includes("search=Cruz"))).toBe(true));
      fireEvent.click(within(screen.getByRole("group", { name: "Booking queue" })).getByRole("button", { name: /^All/ }));
      fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
      fireEvent.click(screen.getByRole("button", { name: "Assignment" }));
      fireEvent.click(screen.getByRole("option", { name: "Assigned" }));
      await waitFor(() => expect(requests.mock.calls.some(([url]) => url.includes("scope=window") && url.includes("search=Cruz") && url.includes("assignment=assigned"))).toBe(true));
      fireEvent.click(screen.getByRole("button", { name: "Remove Assignment filter" }));
      expect(screen.queryByRole("button", { name: "Remove Assignment filter" })).toBeNull();
      expect(search.value).toBe("Cruz");
    });

    it("orders review requirements by wizard priority, and opens the guarded arrival workflow", async () => {
      const onCheckIn = vi.fn();
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
      const arrivals = [{ ...reservations[0], check_in: today, check_out: "2099-09-25" }];
      const requests = vi.fn(async (url: string) => url.includes("/readiness?")
        ? Response.json({ data: { "RSV-A": { checkIn: ["ROOM_REQUIRED", "BALANCE_DUE"] } } }) : bookingResponse(url, arrivals));
      vi.stubGlobal("fetch", requests);
      render(<FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={onCheckIn} />);
      const table = within(await screen.findByRole("region", { name: "Bookings" }));
      expect(await table.findByText("Balance due")).toBeTruthy();
      fireEvent.click(table.getByRole("button", { name: /More actions for Reyes/ }));
      const dialog = within(screen.getByRole("dialog", { name: /Actions for Reyes/ }));
      expect(dialog.getAllByRole("listitem").map(item => item.textContent)).toEqual(["Clear the folio balance", "Select a ready room"]);
      fireEvent.click(dialog.getByRole("button", { name: "Review folio" }));
      expect(onCheckIn).toHaveBeenCalledWith("RSV-A");
    });
  });

  it("keeps attention visible in reservation views with one working search", async () => {
    renderRack();
    fireEvent.click(screen.getByRole("button", { name: "Desk" }));
    expect(screen.getByRole("complementary", { name: "Needs attention" })).toBeTruthy();
    await screen.findByRole("region", { name: "Bookings" });
    const queues = screen.getByRole("group", { name: "Booking queue" });
    fireEvent.click(within(queues).getByRole("button", { name: /In-house/ }));
    expect(within(await screen.findByRole("region", { name: "Bookings" })).getByText("Cruz")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search bookings"), { target: { value: "no-such-guest" } });
    await screen.findByText("No bookings match");
    expect(screen.getAllByLabelText("Search bookings")).toHaveLength(1);
  });

  it("keeps a single Scan QR action in the header", () => {
    const props = renderRack();
    expect(screen.getAllByRole("button", { name: "Scan QR" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Scan QR" }));
    expect(props.onScan).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole("complementary", { name: "Needs attention" })).queryByRole("button", { name: "Scan QR" })).toBeNull();
  });

  it("uses two view controls and preserves the existing arrival workflow", async () => {
    const onCheckIn = vi.fn();
    render(<FrontOfficeRack role="front_desk" workspace="combined" onOpenFolio={vi.fn()} onCheckIn={onCheckIn} onViewRoom={vi.fn()} onNewReservation={vi.fn()} />);
    const views = screen.getByRole("group", { name: "Room bookings views" });
    expect(within(views).getAllByRole("button").map(t => t.textContent?.trim())).toEqual(["Board", "Desk"]);
    fireEvent.click(within(views).getByRole("button", { name: "Desk" }));
    await screen.findByRole("region", { name: "Bookings" });
    fireEvent.click(screen.getByRole("button", { name: /More actions for Reyes/ }));
    expect(screen.getByText(/No outstanding folio balance/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Assign room" }));
    expect(onCheckIn).toHaveBeenCalledWith("RSV-A");
  });

  it("loads full history and distinguishes completed, cancelled and no-show", async () => {
    const history = ["checked_out", "cancelled", "no_show"].map((status, i) => ({ ...reservations[0], id: "CLOSED-" + i, guest_name: "Past guest " + i, status, check_in: "2026-09-01", check_out: "2026-09-03" }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => bookingResponse(url, history)));
    renderRack();
    fireEvent.click(screen.getByRole("button", { name: "Desk" }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading booking history" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Booking date scope" }));
    fireEvent.click(screen.getByRole("option", { name: "Full history · all dates" }));
    const queues = screen.getByRole("group", { name: "Booking queue" });
    fireEvent.click(within(queues).getByRole("button", { name: /Closed/ }));
    expect(await screen.findAllByText(/Past guest/)).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Closed booking outcome" }));
    fireEvent.click(screen.getByRole("option", { name: "Completed" }));
    // The previous rows remain visible but inert while the server updates the list.
    await waitFor(() => expect(screen.queryByText("Past guest 1")).toBeNull());
    expect(screen.queryByText("Past guest 2")).toBeNull();
    expect(screen.getByText("Past guest 0")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Stay window, currently/ })).toBeNull();
  });

  it("withholds incomplete history and allows retry", async () => {
    const fetchMock = vi.fn(async (url: string) => bookingResponse(url)).mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    renderRack();
    fireEvent.click(screen.getByRole("button", { name: "Desk" }));
    await screen.findByRole("button", { name: "Retry history" });
    expect(screen.queryByRole("region", { name: "Bookings" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry history" }));
    await screen.findByRole("region", { name: "Bookings" });
    expect(within(screen.getByRole("region", { name: "Bookings" })).getByText("Reyes")).toBeTruthy();
  });

  it("opens a stay inline and keeps the hotel day unique, including due departures", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    const stays = [
      { ...reservations[0], check_in: today, check_out: "2099-09-25" },
      { ...reservations[1], check_in: "2020-01-01", check_out: today },
      { ...reservations[0], id: "tomorrow", guest_name: "Other guest", check_in: "2099-09-01" },
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => bookingResponse(url, stays)));
    const select = vi.fn();
    const popup = vi.fn();
    const props = { role: "front_desk" as const, workspace: "reservations" as const, onOpenFolio: vi.fn(), onCheckIn: vi.fn(), onOpenReservation: popup };
    const view = render(<FrontOfficeRack {...props} desk={{ select, content: null }} />);
    const desk = within(await screen.findByRole("region", { name: "Bookings" }));
    expect(screen.getByRole("button", { name: "Today 2" }).getAttribute("aria-pressed")).toBe("true");
    expect(desk.queryByText("Other guest")).toBeNull();
    expect(document.getElementById("stay-RSV-B")?.textContent).toContain("Room 101 · Deluxe King");
    fireEvent.click(desk.getByRole("button", { name: "Cruz" }));
    const back = desk.getByRole("button", { name: "Back to selected stay" });
    expect(document.activeElement).toBe(back);
    expect(select).toHaveBeenCalledWith("RSV-B");
    expect(popup).not.toHaveBeenCalled();
    view.rerender(<FrontOfficeRack {...props} desk={{ select, selected: "RSV-B", content: <strong>Selected stay</strong> }} />);
    expect(desk.getByRole("button", { name: "Cruz" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(desk.getByRole("region", { name: "Selected reservation" })).getByText("Selected stay")).toBeTruthy();
    fireEvent.click(back);
    expect(document.activeElement).toBe(desk.getByRole("button", { name: "Cruz" }));
    fireEvent.click(desk.getByRole("button", { name: "Reservations" }));
    expect(select).toHaveBeenLastCalledWith(null);
  });

  it("shares hotel-day counts and actionable context across list and calendar", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    const stays = [
      { ...reservations[0], check_in: today, check_out: "2099-09-25" },
      { ...reservations[1], check_in: "2020-01-01", check_out: today, folio_balance: 1500 },
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => bookingResponse(url, stays)));
    render(<FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    const summary = screen.getByRole("group", { name: "Front office summary" });
    expect(await within(summary).findByText("1 without a room")).toBeTruthy();
    expect(within(summary).getByText("1 with balance due")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "Bookings view" })).getByRole("button", { name: /Calendar/ }));
    expect(screen.getByRole("region", { name: "Booking calendar" })).toBeTruthy();
    expect(within(summary).getByText("1 without a room")).toBeTruthy();
  });

  it("makes summary counts route to the matching in-house queue", async () => {
    renderRack();
    const summary = screen.getByRole("group", { name: "Front office summary" });
    await waitFor(() => expect(within(summary).getByRole("button", { name: /^In-house/ }).querySelector("b")?.textContent).toBe("1"));
    fireEvent.click(within(summary).getByRole("button", { name: /^In-house/ }));
    expect(screen.getByRole("button", { name: "Desk" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(await screen.findByRole("region", { name: "Bookings" })).getByText("Cruz")).toBeTruthy();
    expect(screen.getByText("Full booking history · All dates")).toBeTruthy();
  });

  it("refreshes stay counts on window focus without changing the rack snapshot", async () => {
    let checkedOut = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => bookingResponse(url, checkedOut ? reservations.map(r => ({ ...r, status: "checked_out" })) : reservations)));
    renderRack();
    const summary = screen.getByRole("group", { name: "Front office summary" });
    const count = () => within(summary).getByRole("button", { name: /^In-house/ }).querySelector("b")?.textContent;
    await waitFor(() => expect(count()).toBe("1"));
    checkedOut = true;
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(count()).toBe("0"));
  });

  it("asks for bookings once on return to the tab, keeps the list, and still refreshes on a later window focus", async () => {
    let hidden = false;
    const visibility = vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    const clock = vi.spyOn(Date, "now");
    const fetchMock = vi.fn(async (url: string) => bookingResponse(url));
    vi.stubGlobal("fetch", fetchMock);
    const requests = () => fetchMock.mock.calls.filter(([url]) => url.startsWith("/api/staff/bookings?")).length;
    const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    try {
      render(<FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
      const list = () => within(screen.getByRole("region", { name: "Bookings" }));
      await waitFor(() => expect(list().getByText("Cruz")).toBeTruthy());
      const before = requests();
      hidden = true;
      fireEvent(document, new Event("visibilitychange"));
      hidden = false;
      fireEvent(document, new Event("visibilitychange"));
      expect(list().getByText("Cruz")).toBeTruthy();
      // Let the first request leave before focus arrives, so a second one could not simply replace it.
      await settle();
      fireEvent(window, new Event("focus"));
      expect(list().getByText("Cruz")).toBeTruthy();
      await settle();
      expect(requests()).toBe(before + 1);
      const later = Date.now() + 5_000;
      clock.mockReturnValue(later);
      fireEvent(window, new Event("focus"));
      await waitFor(() => expect(requests()).toBe(before + 2));
    } finally { visibility.mockRestore(); clock.mockRestore(); }
  });

  it("groups the detailed board by floor with selectable room totals", () => {
    render(<FrontOfficeRack role="front_desk" workspace="rooms" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} onViewRoom={vi.fn()} onNewReservation={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Room Management" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Rooms by floor" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desk" })).toBeNull();
    const summary = within(screen.getByRole("group", { name: "Front office summary" }));
    expect(summary.getByRole("button", {name:/All rooms.*4/, pressed:true})).toBeTruthy();
    expect(summary.getByRole("button", {name:/Needs attention/})).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Occupied/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Ready/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Cleaning/ })).toBeTruthy();
  });

  it("keeps density stable when filtering and remembers a detailed grid", async () => {
    render(<FrontOfficeRack role="front_desk" workspace="rooms" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Detailed", pressed: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    expect(screen.getByRole("heading", { name: "Room 101" }).closest("article")?.dataset.variant).toBe("compact");
    const search = screen.getByRole("searchbox", { name: "Search rooms" });
    fireEvent.change(search, { target: { value: "101" } });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Room 101" }).closest("article")?.dataset.variant).toBe("compact"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Room 104" })).toBeNull());
    expect(screen.getByText("Showing 1 room")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search rooms" }));
    expect(screen.getByText("Showing 4 rooms")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Detailed" }));
    expect(screen.getByRole("heading", { name: "Room 104" }).closest("article")?.dataset.variant).toBe("large");
    cleanup();
    render(<FrontOfficeRack role="front_desk" workspace="rooms" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Detailed" }).getAttribute("aria-pressed")).toBe("true");
    localStorage.removeItem("haven-room-rack-density");
    expect(screen.getByRole("heading", { name: "Room 104" }).closest("article")?.dataset.variant).toBe("large");
  });

  it.each(["manager","front_desk"] as const)("switches Rooms inline without changing the section for %s", role => {
    const onSwitchView = vi.fn();
    render(<FrontOfficeRack role={role} workspace="rooms" onSwitchView={onSwitchView} onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    const views = within(screen.getByRole("group", {name:"Room view"}));
    fireEvent.keyDown(views.getByRole("button", {name:"Detailed"}), {key:"End"});
    expect(views.getByRole("button", {name:"Calendar",pressed:true})).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    const timeline = within(screen.getByRole("region", {name:"Booking calendar"}));
    const dates = timeline.getAllByRole("button", {name:/^Select /});
    fireEvent.keyDown(dates[0], {key:"ArrowRight"});
    expect(dates[1].getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(dates[1]);
    fireEvent.click(timeline.getByRole("button", {name:"Agenda"}));
    fireEvent.click(views.getByRole("button", {name:"Detailed"}));
    expect(screen.getByRole("list", {name:"Rooms by floor"})).toBeTruthy();
    expect(onSwitchView).not.toHaveBeenCalled();
  });

  it("retains the range, selected agenda day and room filters when jumping to the rack", async () => {
    const switchView = vi.fn();
    render(<FrontOfficeRack role="front_desk" workspace="reservations" initialView="board" onSwitchView={switchView} onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Agenda" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Agenda date" })).getByRole("button", { name: /Sep 24/ }));
    fireEvent.change(screen.getByLabelText("Search bookings"), { target: { value: "Cruz" } });
    await waitFor(() => expect(screen.queryByText("Room 104")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Room Rack" }));
    expect(switchView).toHaveBeenCalledWith(expect.objectContaining({
      query: "Cruz", calendar: { from: "2026-09-22", days: 7, selection: { mode: "agenda", date: "2026-09-24" } },
    }));
  });

  it("counts and filters occupied rooms from the same linked stay even when the stored status lags", () => {
    render(<FrontOfficeRack role="front_desk" workspace="rooms" onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    const occupied = screen.getByRole("button", { name: /^Occupied/ });
    expect(occupied.querySelector("b")?.textContent).toBe("1");
    fireEvent.click(occupied);
    expect(screen.getByRole("heading", { name: "Room 101" })).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^All rooms/ }));
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });

  it("opens Bookings directly in the calendar and routes Rooms ready back to room management", async () => {
    const navigate = vi.fn();
    render(<FrontOfficeRack role="front_desk" workspace="reservations" initialView="board" onNavigateRooms={navigate} onOpenFolio={vi.fn()} onCheckIn={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Bookings" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Booking calendar" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Room board format" })).toBeNull();
    fireEvent.click(within(screen.getByRole("group", { name: "Front office summary" })).getByRole("button", { name: /^Rooms ready/ }));
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
