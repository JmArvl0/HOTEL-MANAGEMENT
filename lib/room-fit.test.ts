import { describe, expect, it } from "vitest";
import { canAddGuest, largestParty, moveGuest, placingProblem, readyChoices, spreadGuests } from "@/lib/room-fit";

const room = (number: string) => ({ number, floor: Number(number[0]) });
const type = (capacity: number, price: number, ...numbers: string[]) => ({ capacity, units: numbers.length, price: () => price, rooms: numbers.map(room) });

describe("spreading guests", () => {
  it("gives every room a guest and fills evenly by size", () => {
    expect(spreadGuests([2, 4], 5)).toEqual([2, 3]);
    expect(spreadGuests([3, 3, 2], 7)).toEqual([3, 2, 2]);
    expect(spreadGuests([2, 2], 9)).toEqual([2, 2]);
  });
  it("moves a guest between rooms without losing anyone", () => {
    expect(moveGuest([3, 1], [3, 3], 4, 1, 1)).toEqual([2, 2]);
    expect(moveGuest([2, 1], [3, 3], 4, 1, 1)).toEqual([2, 2]);
    expect(moveGuest([1, 1], [3, 3], 2, 0, 1)).toEqual([1, 1]);
    expect(moveGuest([1, 2], [3, 3], 3, 0, -1)).toEqual([1, 2]);
    expect(canAddGuest([1, 1], [3, 3], 2, 0)).toBe(false);
    expect(canAddGuest([1, 2], [3, 3], 3, 0)).toBe(true);
  });
  it("says what is still missing", () => {
    expect(placingProblem(0, 0, 4)).toBe("No rooms yet");
    expect(placingProblem(1, 2, 2)).toBe("Add at least one more room");
    expect(placingProblem(3, 3, 2)).toBe("There are more rooms than guests");
    expect(placingProblem(2, 3, 4)).toBe("1 guest still needs a place");
    expect(placingProblem(2, 4, 4)).toBeNull();
  });
});

describe("ready-made choices", () => {
  const king = type(3, 9000, "401", "402", "304"), twin = type(2, 6400, "405", "201", "205"), suite = type(4, 15600, "501");
  it("finds the cheapest, the closest and the fewest from the free rooms", () => {
    const choices = readyChoices([king, twin, suite], 6);
    const find = (label: string) => choices.find(choice => choice.labels.includes(label))!;
    expect(find("Lowest price")).toMatchObject({ total: 18000, floors: [4] });
    expect(find("All on one floor")).toBe(find("Lowest price"));
    expect(find("Fewest rooms").rooms).toHaveLength(2);
    expect(new Set(choices.map(choice => choice.rooms.map(item => item.number).join())).size).toBe(choices.length);
  });
  it("never uses more rooms of a type than can be sold, or one room twice", () => {
    const [choice] = readyChoices([{ ...king, units: 1 }, twin], 5);
    expect(choice.rooms.filter(item => king.rooms.includes(item))).toHaveLength(1);
    expect(readyChoices([type(2, 100, "101")], 2)).toEqual([]);
    expect(readyChoices([type(2, 100, "101", "102")], 9)).toEqual([]);
  });
  it("stays quick for a large hotel", () => {
    const types = Array.from({ length: 6 }, (_, kind) => type(2 + kind % 3, 1000 + kind, ...Array.from({ length: 40 }, (_, at) => `${1 + at % 8}${kind}${String(at).padStart(2, "0")}`)));
    const start = performance.now();
    expect(readyChoices(types, 8).length).toBeGreaterThan(0);
    expect(performance.now() - start).toBeLessThan(4000);
  });
});

it("knows the largest party four rooms can take", () => expect(largestParty([{ capacity: 4, units: 1 }, { capacity: 3, units: 9 }])).toBe(13));
