// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { readGroupRooms } from "@/lib/group-booking";
import { useSeveralRooms, type SeveralRoomsOptions } from "./use-several-rooms";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockReset());

const type = (name: string, numbers: string[], extra = {}) => ({ name, maxGuests: 3, units: numbers.length, subtotal: 5000, closed: null, breakfast: null,
  rooms: numbers.map(number => ({ id: `id-${number}`, number })), ...extra }) as unknown as SeveralRoomsOptions["types"][number];
const king = type("King", ["301", "302"]), twin = type("Twin", ["201"]), suite = type("Suite", ["501"], { closed: "Needs at least 3 nights" });
const options = { stay: { checkIn: "2027-01-10", checkOut: "2027-01-12" }, types: [king, twin, suite], initialRooms: [],
  depositPolicy: { enabled: true, calculationType: "percentage" as const, percentageBasisPoints: 3000, fixedAmount: 0, holdMinutes: 15, remainingBalanceDue: "" } };

it("picks a different free room each time and never offers more than is left", () => {
  const { result } = renderHook(() => useSeveralRooms(options));
  for (let i = 0; i < 3; i++) act(() => result.current.add(king));
  expect(result.current.rooms.map(room => room.roomId)).toEqual(["id-301", "id-302"]);
  expect(result.current.offers.map(offer => [offer.soldOut, offer.canAdd])).toEqual([[true, false], [false, true], [false, false]]);
  // A room number taken by another room of the booking is not offered again.
  expect(result.current.chosen[0].numbers.map(room => room.number)).toEqual(["301"]);
  act(() => result.current.remove(1));
  expect(result.current.chosen[0].numbers.map(room => room.number)).toEqual(["301", "302"]);
});

it("keeps the choice in the address and continues only with two rooms", () => {
  const { result } = renderHook(() => useSeveralRooms(options));
  act(() => result.current.add(king));
  act(() => result.current.next());
  expect(push).not.toHaveBeenCalled();
  act(() => result.current.add(twin));
  act(() => result.current.setGuests(1, 3));
  expect(readGroupRooms(new URLSearchParams(window.location.search).getAll("room")).map(room => [room.roomId, room.guests])).toEqual([["id-301", 2], ["id-201", 3]]);
  expect(result.current.price.total).toBe(10000);
  act(() => result.current.next());
  expect(push).toHaveBeenCalledWith(expect.stringContaining("/booking/several-rooms/details?"));
});
