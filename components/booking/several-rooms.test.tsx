// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { formatPeso } from "@/lib/format";
import type { GroupRoomType } from "@/lib/group-offer";
import { RoomPasses } from "./room-passes";
import { SeveralRooms } from "./several-rooms";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
afterEach(() => { cleanup(); push.mockReset(); });

const king: GroupRoomType = {
  name: "Deluxe King", beds: "1 king bed", maxGuests: 3, nights: 2, nightlyRate: 2500,
  rateVaries: true, subtotal: 5100, photos: [], closed: null, units: 1, breakfast: null,
  rooms: [{ id: "k1", number: "301", floor: 3, free: true }, { id: "k2", number: "302", floor: 3, free: false }],
};
const twin: GroupRoomType = {
  ...king, name: "Garden Twin", beds: "2 twin beds", photos: ["/room-samples/twin.webp"],
  rooms: [{ id: "t1", number: "201", floor: 2, free: true }],
};
const open = (types = [king, twin]) => render(<SeveralRooms
  stay={{ checkIn: "2027-01-10", checkOut: "2027-01-12" }} types={types} initialRooms={[]} initialParty={4}
  today="2027-01-08" nights={2} taxNote="Taxes included."
  depositPolicy={{ enabled: true, calculationType: "percentage", percentageBasisPoints: 3000, fixedAmount: 0, holdMinutes: 15, remainingBalanceDue: "" }}
/>);
const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });

it("compares nightly rates by floor, keeps filtered selections and continues with the group total", () => {
  open();
  expect(button(/^Room 302, Deluxe King, Taken/).disabled).toBe(true);
  const first = button(/^Room 301, Deluxe King, Available, sleeps 3, From/);
  expect(within(first).getByText("Sample")).toBeTruthy();
  expect(within(button(/^Room 201,/)).queryByText("Sample")).toBeNull();
  fireEvent.click(first);
  fireEvent.click(button(/^Garden Twin/));
  expect(screen.queryByRole("heading", { name: "Floor 3" })).toBeNull();
  expect(button(/^Continue to guest details/).disabled).toBe(true);
  fireEvent.click(button(/^Room 201,/));
  const cart = screen.getByRole("complementary", { name: "Your rooms" });
  expect(within(cart).getByText(formatPeso(10200))).toBeTruthy();
  expect(within(cart).getByText(formatPeso(3060))).toBeTruthy();
  fireEvent.click(button(/^Continue to guest details/));
  const query = new URL(push.mock.calls[0][0], location.href).searchParams;
  expect(query.getAll("room")).toHaveLength(2);
});

it("returns focus to a removed room and explains when just one large room is free", () => {
  open([king]);
  expect(screen.getByRole("link", { name: "search for one room" })).toBeTruthy();
  const tile = button(/^Room 301,/);
  fireEvent.click(tile);
  fireEvent.click(button(/^Remove room 301$/));
  expect(document.activeElement).toBe(tile);
  expect(tile.getAttribute("aria-pressed")).toBe("false");
});

it("filters by floor or beds without changing the selected rooms across layouts", () => {
  open();
  fireEvent.click(button(/^Room 301,/));
  const search = screen.getByRole("searchbox", { name: "Find a room" });
  fireEvent.change(search, { target: { value: "floor 2 twin beds" } });
  fireEvent.click(button(/^Floor plan$/));
  expect(screen.getByRole("heading", { name: "Floor 2" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Floor 3" })).toBeNull();
  fireEvent.click(button(/^Room 201,/));
  fireEvent.keyDown(search, { key: "Escape" });
  fireEvent.click(button(/^Board$/));
  expect(button(/^Room 301,/).getAttribute("aria-pressed")).toBe("true");
  expect(button(/^Room 201,/).getAttribute("aria-pressed")).toBe("true");
});

it("opens the correct guest pass after a reference search without inventing an assignment", () => {
  const rooms = [1, 2].map(position => ({
    id: "R" + position, position, confirmationNumber: "HVN-" + position, roomType: "Garden Twin", guests: 2, guestName: "River",
    status: "confirmed", checkIn: "2027-01-10", checkOut: "2027-01-12", roomNumber: null, roomReady: null, floor: null,
    total: 3200, paid: 1200, onlineShare: 1200, balance: 2000, balanceAvailable: true,
  }));
  render(<RoomPasses rooms={rooms} reference="HVG-1" />);
  fireEvent.change(screen.getByRole("searchbox", { name: "Find a room" }), { target: { value: "hvn-2" } });
  fireEvent.click(button(/^Floor plan$/));
  expect(screen.getByRole("heading", { name: "Floor pending" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open pass for room 2 of 2" }).getAttribute("href")).toBe("/my-reservations/R2");
  expect(screen.queryByRole("button", { name: /Check in|Cancel|Collect/ })).toBeNull();
});
