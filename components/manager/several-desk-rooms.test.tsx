// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { BookingGroup } from "@/lib/booking-groups";
import type { AvailableRoomType } from "@/lib/booking";
import { RoomsBookedTogether } from "@/components/front-desk/rooms-booked-together";
import PaymentCollectionDialog from "./payment-collection-dialog";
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

it("counts the group's own rooms against what is left and stops at four", () => {
  const { result } = renderHook(() => useSeveralDeskRooms(types, () => {}));
  act(() => result.current.add("king"));
  expect(result.current.offers.map(offer => offer.canAdd)).toEqual([false, true]);
  for (let i = 0; i < 3; i++) act(() => result.current.add("twin"));
  expect(result.current.rooms).toHaveLength(4);
  expect(result.current.offers.every(offer => !offer.canAdd)).toBe(true);
  act(() => result.current.setGuests(3, 2));
  act(() => result.current.remove("king"));
  expect(result.current.rooms.map(room => [room.type.id, room.guests])).toEqual([["twin", 1], ["twin", 1], ["twin", 2]]);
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
  click("Continue");
  await screen.findByRole("radio", { name: /Deluxe King/ });
  click("Book several rooms together");
  fireEvent.click(await screen.findByRole("button", { name: "Add a Deluxe King" }));
  click("Add a Garden Twin");
  click("Add a guest to room 2");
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
  roomNumber: null, guests: 2, checkIn: "2027-01-10", checkOut: "2027-01-12", status, guestName: "Maria", total: 1000, paid: 0, balance, onlineShare: 0 });
const group: BookingGroup = { id: "g", reference: "HVG-1", rooms: [member(1, "confirmed", 100.1), member(2, "checked_in", 200.2), member(3, "cancelled", 0)] };

it("lists the rooms and offers group actions only where they apply", () => {
  const onOpen = vi.fn(), onCollect = vi.fn();
  render(<RoomsBookedTogether group={group} currentId="R1" onOpen={onOpen} onCollect={onCollect} onCancel={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Open room 2, Deluxe King" }));
  expect(onOpen).toHaveBeenCalledWith("R2");
  expect(screen.queryByRole("button", { name: "Open room 1, Deluxe King" })).toBeNull();
  expect(screen.getByRole("button", { name: "Collect payment for all rooms" })).toBeTruthy();
  // Only one room has not arrived, so there is no group left to cancel.
  expect(screen.queryByRole("button", { name: /^Cancel/ })).toBeNull();
});

it("collects once for the open rooms and shows a receipt for each", async () => {
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ data: { amount: 300.3, balance: 0, payments: [
    { position: 1, amount: 100.1, receipt: { documentNumber: "OR-1" } }, { position: 2, amount: 200.2, receipt: { documentNumber: "OR-2" } }] } }));
  vi.stubGlobal("fetch", request);
  // The dashboard answers with the opened room's own balance, which is not the group's.
  render(<PaymentCollectionDialog reservation={{ id: "R1", guest_name: "Maria" }} role="front_desk" group={group} onClose={vi.fn()} onSaved={async () => 55} />);
  fireEvent.click(screen.getByRole("button", { name: /Record .*300\.30 via Cash/ }));
  expect(await screen.findByText("OR-2")).toBeTruthy();
  expect(await screen.findByText(/All rooms settled/)).toBeTruthy();
  expect(request.mock.calls[0][0]).toBe("/api/front-desk/booking-groups/g/payment");
  expect(JSON.parse(String(request.mock.calls[0][1].body))).toMatchObject({ amount: 300.3, method: "cash" });
});
