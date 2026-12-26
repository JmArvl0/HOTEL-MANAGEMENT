import { beforeEach, expect, it, vi } from "vitest";
import type { HavenAction } from "./actions";

const mocks = vi.hoisted(() => ({ stay: vi.fn(), tool: vi.fn(), attention: vi.fn(), list: vi.fn(), room: vi.fn() }));
vi.mock("./attention-data", () => ({ loadAttention: mocks.attention }));
vi.mock("./stay-step", () => ({ draftStayStep: mocks.stay }));
vi.mock("./tools", async original => ({ ...await original<object>(), executeAiTool: mocks.tool }));
vi.mock("@/lib/staff-data", () => ({ listForRole: mocks.list }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: () => ({ select: () => ({ eq: (_: string, number: string) => ({ maybeSingle: () => mocks.room(number) }) }) }) } }));
const { createOffers } = await import("./offers");

const action = (kind: HavenAction["kind"], id: string, label: string): HavenAction => ({ kind, id, label, effect: "Extra towels for Ana Reyes" });
const list = (...actions: HavenAction[]) => ({ items: [{ id: "x", actions }, { id: "no-actions" }], missed: [], at: "2026-12-24T00:00:00.000Z" });
beforeEach(() => { vi.resetAllMocks(); mocks.room.mockResolvedValue({ data: { id: "room-1" }, error: null }); });

it("offers only steps of this role, and never shows the AI a record id or a written note", async () => {
  mocks.attention.mockResolvedValue(list({ ...action("task-start", "t1", "Start cleaning room 203"), shown: "Start: Flowers" }, action("rate-approve", "r1", "Approve ₱5,300")));
  const offers = createOffers({ userId: "hk-1", role: "housekeeping" }), seen = await offers.run("getPossibleActions");
  expect(seen).toMatchObject({ actions: [{ ref: "do:0", what: "Start cleaning room 203" }] });
  expect(JSON.stringify(seen)).not.toMatch(/Approve|t1|Ana Reyes|payments|Bookings|Flowers/);
  await offers.run("offerActions", { refs: ["do:0", "do:1", "do:-1", "open:guest_requests", "open:cash_shifts", "made up"] });
  expect(offers.offer.actions.map(item => item.id)).toEqual(["t1"]);
  expect(offers.offer.pages).toEqual(["guest_requests"]);
});

it("ignores a step the AI names before HAVEN listed it", async () => {
  const offers = createOffers({ userId: "mt-1", role: "maintenance" });
  await offers.run("offerActions", { refs: ["do:0"] });
  await offers.run("offerActions", {});
  expect(offers.offer).toEqual({ actions: [], report: null, pages: [], stay: null, graph: null });
});

it("drafts a report for a real room only, and bounds what the AI wrote", async () => {
  const offers = createOffers({ userId: "fd-1", role: "front_desk" });
  mocks.room.mockResolvedValueOnce({ data: null, error: null });
  expect(await offers.run("offerProblemReport", { room: "999", problem: "No hot water", priority: "high" })).toMatchObject({ shown: false });
  expect(offers.offer.report).toBeNull();
  await offers.run("offerProblemReport", { room: "Room 203", problem: "x".repeat(3000), priority: "critical" });
  expect(mocks.room).toHaveBeenLastCalledWith("203");
  expect(offers.offer.report).toMatchObject({ via: "room", id: "room-1", room: "203", priority: null });
  expect(offers.offer.report!.problem).toHaveLength(1000);
});

it("reports through the housekeeper's own cleaning task", async () => {
  mocks.list.mockResolvedValue([{ id: "a", room_number: "203", status: "completed" }, { id: "b", room_number: "203", status: "pending" }, { id: "c", room_number: "203", status: "assigned", assigned_user_id: "hk-1" }]);
  const offers = createOffers({ userId: "hk-1", role: "housekeeping" });
  await offers.run("offerProblemReport", { room: "203", problem: "Broken lamp", priority: "normal" });
  expect(offers.offer.report).toMatchObject({ via: "task", id: "c" });
  expect(await offers.run("offerProblemReport", { room: "500", problem: "Broken lamp", priority: "normal" })).toMatchObject({ shown: false });
});

it("gives problem reports only to the roles whose page can send them", () => {
  for (const role of ["owner", "manager", "admin"] as const) expect(createOffers({ userId: "u", role }).has("offerProblemReport")).toBe(false);
  for (const role of ["front_desk", "housekeeping", "maintenance"] as const) expect(createOffers({ userId: "u", role }).has("offerProblemReport")).toBe(true);
  expect(createOffers({ userId: "u", role: "guest" }).has("deleteRoom")).toBe(false);
});

it("lets only Front Desk prepare a step for a guest, and never tells the AI who the guest is", async () => {
  for (const role of ["owner", "manager", "admin", "housekeeping", "maintenance"] as const) expect(createOffers({ userId: "u", role }).has("offerStayStep")).toBe(false);
  const offers = createOffers({ userId: "fd-1", role: "front_desk" });
  mocks.stay.mockResolvedValueOnce("There is no room 999. Ask for the right room number.");
  expect(await offers.run("offerStayStep", { step: "extend", room: "999" })).toEqual({ shown: false, note: "There is no room 999. Ask for the right room number." });
  expect(offers.offer.stay).toBeNull();
  mocks.stay.mockResolvedValueOnce({ step: "extend", reservationId: "rsv1", guest: "Ana Reyes", room: "203", roomType: "Garden Twin", checkIn: "2026-12-24", checkOut: "2026-12-26", newCheckOut: "2026-12-27" });
  const seen = await offers.run("offerStayStep", { step: "extend", room: "203" });
  expect(seen).toMatchObject({ shown: true, room: "203", newCheckOut: "2026-12-27" });
  expect(JSON.stringify(seen)).not.toMatch(/Ana|rsv1/);
  expect(offers.offer.stay).toMatchObject({ guest: "Ana Reyes", reservationId: "rsv1" });
});

it("shows and explains the same seven nights from tonight without changing the eight-day forecast", async () => {
  const days = ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]
    .map((date, index) => ({ date, knownOccupancyPct: index === 7 ? 120 : 40, predictedOccupancyPct: index === 7 ? undefined : 50 }));
  mocks.tool.mockResolvedValue({ today: days[0].date, days });
  const offers = createOffers({ userId: "o", role: "owner" });
  const result = await offers.run("showGraph", { graph: "occupancy" });
  expect(result).toMatchObject({ shown: true, figures: { days: days.slice(0, 7) } });
  expect(offers.offer.graph?.points.map(point => point.name)).toEqual([
    "Sat, Dec 26", "Sun, Dec 27", "Mon, Dec 28", "Tue, Dec 29", "Wed, Dec 30", "Thu, Dec 31", "Fri, Jan 1",
  ]);
  expect(offers.offer.graph?.max).toBe(100);
  expect(offers.offer.graph?.note).toBeUndefined();
  expect(days).toHaveLength(8);
});

it("draws only the graphs of this role, from HAVEN's record and not from the AI", async () => {
  const names = (role: "owner" | "manager" | "admin" | "front_desk" | "housekeeping" | "maintenance") => {
    const tool = createOffers({ userId: "u", role }).declarations.find(item => item.name === "showGraph");
    return (tool?.parameters?.properties?.graph as { enum?: string[] } | undefined)?.enum ?? [];
  };
  expect(names("owner")).toContain("income");
  for (const role of ["manager", "admin", "front_desk", "housekeeping", "maintenance"] as const) expect(names(role)).not.toContain("income");
  expect(names("housekeeping")).toEqual(expect.arrayContaining(["cleaning"]));
  const read: string[] = [], offers = createOffers({ userId: "hk-1", role: "housekeeping" }, record => read.push(record));
  expect(await offers.run("showGraph", { graph: "income" })).toMatchObject({ shown: false });
  expect(mocks.tool).not.toHaveBeenCalled();
  mocks.tool.mockResolvedValue({ days: [{ date: "2026-12-26", checkoutCleans: 3, stayoverServices: 4 }] });
  expect(await offers.run("showGraph", { graph: "cleaning", values: [999] })).toMatchObject({ shown: true });
  expect(offers.offer.graph?.points[0].values).toEqual([3, 4]);
  expect(read).toEqual(["getHousekeepingForecast"]);
});
