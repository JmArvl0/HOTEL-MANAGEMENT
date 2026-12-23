// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { readGroupRooms } from "@/lib/group-booking";
import { useSeveralRooms, type SeveralRoomsOptions } from "./use-several-rooms";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockReset());

const type = (name: string, numbers: string[], extra = {}) => ({ name, maxGuests: 3, units: numbers.length, subtotal: 5000, closed: null, breakfast: null,
  rooms: numbers.map(number => ({ id: `id-${number}`, number, floor: Number(number[0]), free: true })), ...extra }) as unknown as SeveralRoomsOptions["types"][number];
const king = type("King", ["301", "302"]), twin = type("Twin", ["201"]), suite = type("Suite", ["501"], { closed: "Needs at least 3 nights" });
twin.rooms.push({ id: "id-202", number: "202", floor: 2, free: false });
const options = { stay: { checkIn: "2027-01-10", checkOut: "2027-01-12" }, types: [king, twin, suite], initialRooms: [], initialParty: 5,
  depositPolicy: { enabled: true, calculationType: "percentage" as const, percentageBasisPoints: 3000, fixedAmount: 0, holdMinutes: 15, remainingBalanceDue: "" } };
const open = () => renderHook(() => useSeveralRooms(options)).result;
const states = (hook: ReturnType<typeof open>) => Object.fromEntries(hook.current.floors.flatMap(floor => floor.rooms).map(room => [room.number, [room.state, room.canPick]]));

it("shows every numbered room by floor and lets only free ones be chosen", () => {
  const hook = open();
  expect(hook.current.floors.map(floor => floor.floor)).toEqual([5, 3, 2]);
  expect(states(hook)).toEqual({ 501: ["closed", false], 301: ["free", true], 302: ["free", true], 201: ["free", true], 202: ["taken", false] });
  expect(hook.current.maxParty).toBe(9);
});

it("gives everyone a place as rooms, guests and the party change", () => {
  const hook = open();
  act(() => hook.current.toggle(king, "id-302"));
  expect(hook.current.problem).toBe("2 guests still need a place");
  act(() => hook.current.toggle(twin, "id-201"));
  expect(hook.current.rooms.map(room => [room.roomId, room.guests])).toEqual([["id-201", 3], ["id-302", 2]]);
  act(() => hook.current.seat(1, 1));
  expect(hook.current.rooms.map(room => room.guests)).toEqual([2, 3]);
  act(() => hook.current.setParty(4));
  expect(hook.current.rooms.map(room => room.guests)).toEqual([2, 2]);
  act(() => hook.current.toggle(king, "id-302"));
  expect(hook.current.rooms.map(room => room.roomId)).toEqual(["id-201"]);
});

it("offers ready-made choices that can be continued at once", () => {
  const hook = open();
  act(() => hook.current.choose(hook.current.choices[0]));
  expect(hook.current.problem).toBeNull();
  expect(hook.current.rooms).toHaveLength(2);
});

it("keeps the choice in the address and continues only when everyone has a place", () => {
  const hook = open();
  act(() => hook.current.toggle(king, "id-301"));
  act(() => hook.current.next());
  expect(push).not.toHaveBeenCalled();
  act(() => hook.current.toggle(twin, "id-201"));
  const address = new URLSearchParams(window.location.search);
  expect(address.get("party")).toBe("5");
  expect(readGroupRooms(address.getAll("room")).map(room => [room.roomId, room.guests])).toEqual([["id-201", 3], ["id-301", 2]]);
  expect(hook.current.price.total).toBe(10000);
  act(() => hook.current.next());
  expect(push).toHaveBeenCalledWith(expect.stringContaining("/booking/several-rooms/details?"));
});
