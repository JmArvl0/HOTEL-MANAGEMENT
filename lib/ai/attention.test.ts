import { describe, expect, it } from "vitest";
import type { CashReview, Drawer } from "@/lib/cash-review";
import type { CommandCenterData } from "@/lib/command-center";
import { buildAttention, currentRate, type AttentionSources, type Decisions } from "./attention";
import type { RatePlan } from "@/lib/rate-plans";

const at = "2026-12-23T01:00:00Z";
const drawer = (change: Partial<Drawer> = {}): Drawer => ({ id: "d1", who: "Ana Cruz", day: "yesterday", openedAt: at, closedAt: at, opening: 2000, received: 10500, refunded: 0, other: 0, expected: 12500, counted: 12000, difference: -500, reviewed: false, recent: true, cashierNote: "", reviewNote: "", reviewer: "", ...change });
const cash = (drawers: Drawer[] = [], refunds: CashReview["refunds"] = []): AttentionSources["cash"] => ({ data: { assigned: true, drawers, loose: [], refunds }, at });
const decisions = (change: Partial<Decisions> = {}): AttentionSources["decisions"] => ({ data: { rates: [], promos: 0, rules: 0, ...change }, at });
type Board = NonNullable<CommandCenterData["board"]["data"]>; type Work = NonNullable<CommandCenterData["work"]["data"]>;
const overview = (change: { board?: Partial<Board>; work?: Partial<Work>; approvals?: number | null; low?: number } = {}): AttentionSources["overview"] => ({ at, data: {
  board: { at, data: { ready: 4, arrivalRemaining: 6, arrivalsNotReady: 0, arrivalsNoRoom: 1, firstNotReady: null, ...change.board } },
  work: { at, data: { housekeeping: 8, maintenance: 3, requests: 5, overdueHousekeeping: 0, overdueRequests: 0, criticalMaintenance: 0, freshness: { housekeeping: at, maintenance: at, requests: at, transport: at }, ...change.work } },
  approvals: change.approvals === null ? { data: null, at: null } : { data: change.approvals ?? 0, at },
  stock: { at, data: { low: change.low ?? 0, lowStock: Array.from({ length: change.low ?? 0 }, (_, n) => ({ id: `s${n}`, name: n ? `Item ${n}` : "Bath towels", quantity: 6, unit: "pieces", reorderPoint: 20 })) } },
} as unknown as CommandCenterData });
const rate = { id: "r1", roomType: "Deluxe", rate: 5300, now: 4800, from: "2026-12-26", to: "2026-12-26", reason: "Holiday demand", published: true };
const ids = (result: ReturnType<typeof buildAttention>) => result.items.map(item => item.id);

describe("what needs the Owner", () => {
  it("leads with cash, then decisions, then what to watch", () => {
    const result = buildAttention("owner", { overview: overview({ board: { arrivalsNotReady: 3, firstNotReady: "14:00" }, approvals: 1, low: 2 }), cash: cash([drawer()]), decisions: decisions({ rates: [rate], promos: 1 }) });
    expect(ids(result)).toEqual(["cash", "rates", "approvals", "rooms", "offers", "supplies"]);
    expect(result.items[0]).toMatchObject({ fact: "₱500 short", context: "Yesterday's cash shift", verb: "Review", place: "financial" });
    expect(result.items[0].lines).toContainEqual(["Counted cash", "₱12,000"]);
    expect(result.items[1]).toMatchObject({ fact: "₱5,300 Deluxe rate", context: "Sat, Dec 26, from ₱4,800", verb: "Approve", place: "room_types" });
    expect(result.items[3]).toMatchObject({ fact: "3 rooms not ready", context: "First guest at 2:00 PM", verb: "Watch", place: "operations" });
    expect(result.missed).toEqual([]);
  });
  it("drops an item as soon as its record is settled", () => {
    const settled = buildAttention("owner", { overview: overview(), cash: cash([drawer({ reviewed: true }), drawer({ id: "d2", difference: 0 })]), decisions: decisions() });
    expect(settled).toMatchObject({ items: [], missed: [] });
  });
  it("marks an item as changed when its facts change", () => {
    const mark = (difference: number) => buildAttention("owner", { overview: overview(), cash: cash([drawer({ difference })]), decisions: decisions() }).items[0].mark;
    expect(mark(-500)).toBe(mark(-500));
    expect(mark(-500)).not.toBe(mark(-700));
  });
  it("handles several shifts, one without a count, and centavos", () => {
    const several = buildAttention("owner", { overview: overview(), cash: cash([drawer({ difference: null, counted: null }), drawer({ id: "d2", difference: 20.5 })]), decisions: decisions() }).items[0];
    expect(several).toMatchObject({ fact: "2 cash shifts do not match", context: "Largest: no cash count" });
    expect(several.lines[1]).toEqual(["Ana Cruz, yesterday", "₱20.50 over"]);
  });
});

describe("what needs the Manager", () => {
  it("asks only the Manager to inspect rooms back from a serious repair", () => {
    const sources = { overview: overview({ board: { toInspect: 2 } }), cash: cash(), decisions: null };
    expect(buildAttention("manager", sources).items).toMatchObject([{ id: "inspect", place: "housekeeping_tasks", fact: "2 rooms to inspect" }]);
    const waiting = { ...sources, inspections: { data: [{ id: "t1", room: "101" }], at: null } };
    expect(buildAttention("manager", waiting).items[0].actions).toMatchObject([{ kind: "inspect-pass", id: "t1", label: "Pass the inspection of room 101" }, { kind: "inspect-fail", id: "t1" }]);
    expect(ids(buildAttention("owner", { ...sources, decisions: decisions() }))).toEqual([]);
  });
  it("opens the Manager's own pages and asks to act, not to watch", () => {
    const result = buildAttention("manager", { overview: overview({ board: { arrivalsNotReady: 1 }, work: { overdueRequests: 1, criticalMaintenance: 2, overdueHousekeeping: 1 } }), cash: cash([drawer()]), decisions: null });
    expect(result.items.map(({ id, place, verb }) => [id, place, verb])).toEqual([
      ["cash", "reconciliation", "Review"], ["rooms", "housekeeping_tasks", "Check"], ["requests", "guest_requests", "Check"], ["repairs", "maintenance_orders", "Check"], ["cleaning", "housekeeping_tasks", "Check"],
    ]);
    expect(result.items[2].fact).toBe("1 guest request is late");
  });
});

it("names what could not be read instead of calling it clear", () => {
  const none = { data: null, at: null };
  expect(buildAttention("owner", { overview: none, cash: none, decisions: none })).toMatchObject({ items: [], missed: ["Hotel overview", "Cash shifts and refunds", "Rate and promo proposals"] });
  const partly = buildAttention("manager", { overview: overview({ approvals: null, work: { overdueRequests: null } }), cash: cash(), decisions: null });
  expect(partly.missed).toEqual(["Approvals", "Guest requests"]);
});

it("compares a proposal with the rate guests pay on that night", () => {
  const plan = { id: "p", room_type_id: "t", name: "Peak", start_date: "2026-12-20", end_date: "2026-12-31", days_of_week: 127, nightly_rate: 5000, status: "active" } as RatePlan;
  expect(currentRate("4800", [], "2026-12-26")).toBe(4800);
  expect(currentRate("4800", [plan], "2026-12-26")).toBe(5000);
});

describe("a rate that is not ready to approve", () => {
  const waiting = (...rates: Decisions["rates"]) => buildAttention("owner", { overview: overview(), cash: cash([]), decisions: decisions({ rates }) }).items.find(item => item.id === "rates")!;
  it("asks for a review, without claiming that guests pay an old rate", () => {
    const draft = waiting({ ...rate, roomType: "Garden Twin Deluxe", rate: 0, now: 0, from: null, to: null, reason: "", published: false });
    expect(draft).toMatchObject({ verb: "Review", actions: [] });
    expect(draft.next).toBe("Guests cannot book this room type yet. Check the room type and its rate before you decide.");
    expect(draft.lines).toContainEqual(["Published", "No"]);
    expect(waiting({ ...rate, rate: 0 })).toMatchObject({ verb: "Review", actions: [] });
  });
  it("still lets the ready ones be approved", () => {
    const item = waiting({ ...rate, id: "r0", published: false }, rate);
    expect(item.verb).toBe("Approve");
    expect(item.actions?.map(action => action.id)).toEqual(["r1", "r1"]);
  });
});
