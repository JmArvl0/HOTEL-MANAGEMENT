import { describe, expect, it } from "vitest";
import { bookingDetailsSchemaFor } from "@/lib/booking";
import { encodeGroupRoom, groupEstimate, groupHeldRooms, groupListText, groupQuery, groupRoomsSchema, readGroupRooms, roomEstimate, sumPesos } from "@/lib/group-booking";

const king = { roomType: "King | View", roomId: "room-1", guests: 2 };
const twin = { roomType: "Twin", roomId: "room-2", guests: 1, breakfastOfferId: "11111111-1111-4111-8111-111111111111" };
const percent = { enabled: true, calculationType: "percentage" as const, percentageBasisPoints: 3000, fixedAmount: 0, holdMinutes: 15, remainingBalanceDue: "" };

describe("rooms in the address", () => {
  it("round-trips every room, including a type name with the separator", () => {
    const query = groupQuery({ checkIn: "2027-01-10", checkOut: "2027-01-12" }, [king, twin], "hold-1");
    expect(readGroupRooms(query.getAll("room"))).toEqual([{ ...king, breakfastOfferId: undefined }, twin]);
    expect(query.get("hold")).toBe("hold-1");
  });
  it("drops unreadable and repeated rooms and stops at four", () => {
    const rooms = [1, 2, 3, 4, 5].map(n => encodeGroupRoom({ ...king, roomId: `r${n}` }));
    expect(readGroupRooms(["broken", "0||r9|King", rooms[0], ...rooms])).toHaveLength(4);
    expect(readGroupRooms(undefined)).toEqual([]);
  });
});

describe("group rules", () => {
  it("takes 2 to 4 rooms with different room numbers", () => {
    expect(groupRoomsSchema.safeParse([king]).success).toBe(false);
    expect(groupRoomsSchema.safeParse([king, king]).success).toBe(false);
    expect(groupRoomsSchema.safeParse([king, twin]).success).toBe(true);
    expect(groupRoomsSchema.safeParse([1, 2, 3, 4, 5].map(n => ({ ...king, roomId: `r${n}` }))).success).toBe(false);
  });
  it("reads a body with rooms as a group and any other body as one room", () => {
    expect(bookingDetailsSchemaFor({ rooms: [] })).not.toBe(bookingDetailsSchemaFor({ roomType: "King" }));
    expect(bookingDetailsSchemaFor(null)).toBe(bookingDetailsSchemaFor({ roomType: "King" }));
  });
});

describe("group amounts", () => {
  it("adds in whole centavos", () => expect(sumPesos([0.1, 0.2, "1500.55", null, undefined])).toBe(1500.85));
  it("takes the promo off its own room only and totals the separate deposits", () => {
    const plain = groupEstimate([5000, 3000], percent);
    const promo = groupEstimate([5000, 3000], percent, { code: "SAVE", offer: "", discount: 500, position: 2 });
    expect(promo.total).toBe(7500);
    expect(promo.deposits[0]).toBe(plain.deposits[0]);
    expect(promo.deposit).toBe(sumPesos(promo.deposits));
    expect(promo.balance).toBe(sumPesos([promo.total, -promo.deposit]));
  });
  it("prices breakfast for every guest of the room that asked for it", () => {
    const type = { subtotal: 4000, breakfast: { id: twin.breakfastOfferId, pricePerGuest: 350 } };
    expect(roomEstimate(type, { ...twin, guests: 2 })).toBe(4700);
    expect(roomEstimate(type, king)).toBe(4000);
  });
});

it("names the rooms in a sentence", () => {
  expect(groupListText(["King", "Twin", "King"])).toBe("2 x King and Twin");
  expect(groupListText(["King"])).toBe("King");
});
it("shows the held rooms of one booking as one entry in room order", () => {
  const holds = [{ token: "b", booking_group_id: "g", group_position: 2 }, { token: "single" }, { token: "a", booking_group_id: "g", group_position: 1 }];
  expect(groupHeldRooms(holds).map(rooms => rooms.map(room => room.token))).toEqual([["a", "b"], ["single"]]);
});
