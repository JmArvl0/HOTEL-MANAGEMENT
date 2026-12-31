// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import type { BookingGroup } from "@/lib/booking-groups";
import type { AvailableRoomType } from "@/lib/booking";
import { RoomsBookedTogether } from "@/components/front-desk/rooms-booked-together";
import PaymentCollectionDialog, { currentGroupBalance } from "./payment-collection-dialog";
import { useSeveralDeskRooms } from "./use-several-desk-rooms";
import WalkInDialog from "./walk-in-dialog";

beforeAll(() => {
  window.matchMedia ??= ((media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const types = [
  { id: "king", name: "Deluxe King", beds: "King", maxGuests: 3, nights: 2, availableUnits: 1, subtotal: 9000 },
  { id: "twin", name: "Garden Twin", beds: "Twin", maxGuests: 2, nights: 2, availableUnits: 5, subtotal: 6400 },
] as AvailableRoomType[];

it("counts the group's own rooms against what is left, stops at four and seats everyone", () => {
  const { result } = renderHook(() => useSeveralDeskRooms(types, 6, () => {}));
  act(() => result.current.setCount(types[0], 1));
  expect(result.current.offers.map(offer => offer.most)).toEqual([1, 3]);
  expect(result.current.problem).toBe("3 guests still need a place");
  act(() => result.current.setCount(types[1], 3));
  expect(result.current.rooms.map(room => [room.type.id, room.guests])).toEqual([["king", 2], ["twin", 2], ["twin", 1], ["twin", 1]]);
  expect(result.current.problem).toBeNull();
  act(() => result.current.seat(0, 1));
  expect(result.current.rooms.map(room => room.guests)).toEqual([3, 1, 1, 1]);
  act(() => result.current.setCount(types[0], 0));
  expect(result.current.rooms.map(room => room.guests)).toEqual([2, 2, 2]);
});

it("books several rooms in one request and recovers a lost answer without booking twice", async () => {
  const onCreated = vi.fn();
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("calendar=1")) return Response.json({ data: { hotelToday: "2026-12-20" } });
    if (url.includes("availability")) return Response.json({ data: types });
    if (init?.method === "POST") throw new Error("The network dropped after commit");
    return Response.json({ data: { reservation_id: "RSV-1", confirmation_number: "HVN-1", total: 15400 } });
  });
  vi.stubGlobal("fetch", request);
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  render(<WalkInDialog hotelToday="2026-12-20" initialGuest={{ id: "g1", name: "Maria Santos", email: "maria@example.invalid", phone: "+639171234567" }} onClose={vi.fn()} onCreated={onCreated} />);
  await screen.findByRole("radio", { name: /Deluxe King/ });
  click("Book several rooms together");
  const count = async (type: string, number: string) => fireEvent.click(within(await screen.findByRole("group", { name: `${type}, number of rooms` })).getByRole("button", { name: number }));
  await count("Deluxe King", "1");
  const search = screen.getByRole("searchbox", { name: "Find a room" });
  fireEvent.change(search, { target: { value: "twin" } });
  expect(screen.queryByRole("group", { name: "Deluxe King, number of rooms" })).toBeNull();
  click("Floor plan");
  expect(screen.getByText("Illustrative layouts")).toBeTruthy();
  click("Garden Twin details");
  expect(screen.getByText("Illustrative layout")).toBeTruthy();
  click("Back to rooms");
  fireEvent.keyDown(search, { key: "Escape" });
  expect((search as HTMLInputElement).value).toBe("");
  click("Board");
  expect((screen.getByRole("button", { name: "Review reservation" }) as HTMLButtonElement).disabled).toBe(true);
  await count("Garden Twin", "1");
  fireEvent.change(screen.getByRole("spinbutton", { name: "Guests" }), { target: { value: "3" } });
  click("More guests in room 2");
  expect(screen.getByText("Quoted total, 2 rooms")).toBeTruthy();
  click("Review reservation");
  expect(screen.getByText("Room 2: Garden Twin")).toBeTruthy();
  click("Create 2 reservations");
  fireEvent.click(await screen.findByRole("button", { name: "Check booking status" }));
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "RSV-1", rooms: 2, total: 15400 })));
  const writes = request.mock.calls.filter(([, init]) => init?.method === "POST");
  expect(writes.map(([url]) => url)).toEqual(["/api/front-desk/booking-groups"]);
  expect(JSON.parse(String(writes[0][1]!.body)).rooms).toEqual([
    { roomType: "Deluxe King", guests: 1, quotedTotal: 9000 }, { roomType: "Garden Twin", guests: 2, quotedTotal: 6400 }]);
});

const member = (position: number, status: string, balance: number) => ({ id: `R${position}`, position, confirmationNumber: `HVN-${position}`, roomType: "Deluxe King",
  roomNumber: null, guests: 2, checkIn: "2027-01-10", checkOut: "2027-01-12", status, guestName: "Maria", total: 1000, paid: 0, balance, onlineShare: 0, floor: null, roomReady: null });
const group: BookingGroup = { id: "g", reference: "HVG-1", rooms: [member(1, "confirmed", 100.1), member(2, "checked_in", 200.2), member(3, "cancelled", 0)] };

it("lists the rooms and offers group actions only where they apply", () => {
  const onOpen = vi.fn(), onCollect = vi.fn();
  const ready = { ...group, rooms: [...group.rooms, { ...member(4, "confirmed", 0), roomNumber: "304", floor: 3, roomReady: true }] };
  const show = (today: string, value = ready) => render(<RoomsBookedTogether group={value} currentId="R1" today={today} onOpen={onOpen} onCollect={onCollect} onCancel={vi.fn()} />);
  show("2027-01-10");
  fireEvent.click(screen.getByRole("button", { name: "Check in, room 4, Deluxe King" }));
  expect(onOpen).toHaveBeenCalledWith("R4");
  expect(screen.queryByRole("button", { name: /room 1,/ })).toBeNull();
  expect(screen.getByText("Needs a room")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Collect for all rooms" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cancel rooms" })).toBeTruthy();
  cleanup();
  show("2027-01-09");
  expect(screen.queryByRole("button", { name: /^Check in/ })).toBeNull();
  cleanup();
  // Only one room has not arrived, so there is no group left to cancel.
  show("2027-01-10", group);
  expect(screen.queryByRole("button", { name: /^Cancel/ })).toBeNull();
});

it("collects once for the open rooms and shows a receipt for each", async () => {
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ data: { amount: 300.3, balance: 0, payments: [
    { position: 1, amount: 100.1, receipt: { documentNumber: "OR-1" } }, { position: 2, amount: 200.2, receipt: { documentNumber: "OR-2" } }] } }));
  vi.stubGlobal("fetch", request);
  // The refreshed group has a newer charge than the receipt.
  render(<PaymentCollectionDialog reservation={{ id: "R1", guest_name: "Maria" }} role="front_desk" group={group} onClose={vi.fn()} onSaved={async () => 55} />);
  fireEvent.click(screen.getByRole("button", { name: "Review payment" }));
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Record .*300\.30 via Cash/ }));
  expect(await screen.findByText("OR-2")).toBeTruthy();
  expect(await screen.findByText(/₱55.00 still due/)).toBeTruthy();
  expect(request.mock.calls[0][0]).toBe("/api/front-desk/booking-groups/g/payment");
  expect(JSON.parse(String(request.mock.calls[0][1].body))).toMatchObject({ amount: 300.3, method: "cash" });
});

it("only confirms refreshed group balances for the same rooms with known invoices", () => {
  const fresh = { ...group, rooms: group.rooms.map(room => ({ ...room, balance: 0, balanceAvailable: true })) };
  expect(currentGroupBalance(group, fresh)).toBe(0);
  expect(currentGroupBalance(group, { ...fresh, id: "other" })).toBeNull();
  expect(currentGroupBalance(group, { ...fresh, rooms: fresh.rooms.slice(1) })).toBeNull();
  fresh.rooms[0].balance = 200;
  expect(currentGroupBalance(group, fresh)).toBe(200);
  fresh.rooms[0].balanceAvailable = false;
  expect(currentGroupBalance(group, fresh)).toBeNull();
});

it("keeps the entire group in view-only totals and searches by status, guest or assigned floor", () => {
  const onOpen = vi.fn();
  const value = { ...group, rooms: [group.rooms[0], { ...group.rooms[1], roomNumber: "201", floor: 2 }, group.rooms[2]] };
  render(<RoomsBookedTogether group={value} currentId="R1" today="2027-01-10" onOpen={onOpen} />);
  expect(screen.getByRole("button", { name: "Board" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("button", { name: /Collect|Cancel rooms|Assign|Check in/ })).toBeNull();
  const field = screen.getByRole("searchbox", { name: "Find a room" });
  fireEvent.change(field, { target: { value: "maria floor 2 checked" } });
  fireEvent.click(screen.getByRole("button", { name: "Floor plan" }));
  expect(screen.getByRole("heading", { name: "Floor 2" })).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByText("₱300.30")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open booking, room 2, Deluxe King" }));
  expect(onOpen).toHaveBeenCalledWith("R2");
  fireEvent.change(field, { target: { value: "nonexistent" } });
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByRole("heading", { name: "Floor pending" })).toBeTruthy();
});

it("withholds a partial group total and collect action if an active invoice is missing", () => {
  const value = { ...group, rooms: [...group.rooms, { ...member(4, "confirmed", 0), balanceAvailable: false }] };
  render(<RoomsBookedTogether group={value} currentId="R1" today="2027-01-10" onOpen={vi.fn()} onCollect={vi.fn()} />);
  expect(screen.getByText("Due for active rooms").textContent).toContain("Unavailable");
  expect(screen.queryByRole("button", { name: "Collect for all rooms" })).toBeNull();
});

it("shows partial shares and the exact remaining amount on each active folio before posting", () => {
  render(<PaymentCollectionDialog reservation={{ id: "R1" }} role="front_desk" group={group} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Amount (PHP)" }), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "Review payment" }));
  const rows = within(screen.getByRole("table", { name: "Payment by room" })).getAllByRole("row");
  expect(rows).toHaveLength(3);
  expect(rows[1].textContent).toContain("₱33.34₱66.76 left");
  expect(rows[2].textContent).toContain("₱66.66₱133.54 left");
});
