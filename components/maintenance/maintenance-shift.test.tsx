// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MaintenanceShift from "@/components/maintenance/maintenance-shift";
import { buildMaintenanceHome } from "@/lib/maintenance-home";
import type { Repair } from "@/lib/repairs";
import { saveHeldSteps, UNDO_LIMIT_MS } from "@/components/shift/shift-kit";

const NOW = new Date("2026-12-15T04:00:00Z"); // noon in Manila
const repair = (id: string, room: string | null, over: Partial<Repair> = {}): Repair => ({
  id, room_number: room, target_label: room ? null : "Pool deck", issue: `Problem ${id}`, category: "Plumbing", priority: "normal", severity: null, status: "open", assignee: null, assigned_user_id: null,
  serviceability_impact: "serviceable", serviceability_reason: null, diagnosis: null, parts_status: "none", external_service_required: false, estimated_completion: null, waiting_reason: null, resolution: null, version: 1,
  created_at: "2026-12-14T02:00:00Z", resolved_at: null, completed_at: null, ...over });
const mine = { assigned_user_id: "me", assignee: "Leo" };
let orders: Repair[] = [], homeFails = false, postStatus = 200;
const onOpenRepairs = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); homeFails = false; postStatus = 200;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      if (postStatus === 200) { const [id, action] = url.split("/").slice(-2); orders = orders.map(order => order.id === id ? { ...order, ...(action === "assign" ? { ...mine, status: "assigned" } : action === "start" ? { status: "in_progress" } : { status: "completed", completed_at: NOW.toISOString() }) } as Repair : order); }
      return Response.json(postStatus === 200 ? { data: {} } : { error: "This order is assigned to another technician." }, { status: postStatus });
    }
    if (url.includes("maintenance_orders")) return Response.json({ data: orders });
    if (homeFails) return Response.json({ error: "Unavailable" }, { status: 503 });
    return Response.json({ data: buildMaintenanceHome({ orders: orders.map(order => ({ ...order, room_id: null })), arrivals: [{ room_id: null, room_number: "304", expected_arrival: "15:00:00" }], occupiedRooms: [], assets: [],
      rooms: ["201", "204", "304", "501"].map(number => ({ number, floor: Number(number[0]) })) }, { today: "2026-12-15", actorId: "me" }) });
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const posts = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST").map(([url]) => url);
async function show(rows: Repair[]) {
  orders = rows;
  render(<MaintenanceShift actorId="me" staffName="Leo Garcia" onOpenRepairs={onOpenRepairs} onScan={vi.fn()} />);
  return within(await screen.findByRole("region", { name: "Do this now" }));
}

it("opens the selected repair from Timeline without claiming it or changing the Brief", async () => {
  const now = await show([repair("a", "501"), repair("b", "304")]);
  expect(await now.findByText("Guest arrives 3:00 PM, in 3 hr")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Brief" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
  const schedule = within(screen.getByRole("region", { name: "Repair schedule" }));
  expect(schedule.getByRole("button", { name: /304.*3:00 PM/ })).toBeTruthy();
  fireEvent.click(schedule.getByRole("button", { name: /501.*Problem a/ }));
  fireEvent.click(schedule.getByRole("button", { name: "Repair details" }));
  expect(await screen.findByRole("dialog", { name: /Problem a/ })).toBeTruthy();
  expect(posts()).toEqual([]);
});

it("puts the room with a guest arriving first, with the time, then goes floor by floor", async () => {
  const now = await show([repair("a", "501"), repair("b", "304", { priority: "low" }), repair("c", null), repair("d", "201")]);
  expect(await now.findByText("Guest arrives 3:00 PM, in 3 hr")).toBeTruthy();
  const route = screen.getByRole("region", { name: "Then, floor by floor" });
  expect([...route.querySelectorAll(".maintenance-stop strong")].map(item => item.textContent)).toEqual(["Floor 2", "Floor 5", "Shared areas"]);
});

it("claims and starts from the card, one tap each", async () => {
  await show([repair("b", "304")]);
  fireEvent.click(await screen.findByRole("button", { name: "Claim" }));
  fireEvent.click(await screen.findByRole("button", { name: "Start repair" }));
  await screen.findByRole("button", { name: "Record the cause" });
  expect(posts()).toEqual(["/api/maintenance/orders/b/assign", "/api/maintenance/orders/b/start"]);
});

it("holds a closed order so it can be undone, and sends it before the next step", async () => {
  await show([repair("a", "304", { ...mine, status: "resolved" }), repair("b", "201", { ...mine, status: "resolved" })]);
  fireEvent.click(await screen.findByRole("button", { name: "Close order" }));
  await screen.findByText("Room 304 closed");
  expect(posts()).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Problem a" })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Close order" }));
  await screen.findByRole("heading", { name: "Problem b" });
  fireEvent.click(screen.getByRole("button", { name: "Close order" }));
  await waitFor(() => expect(posts()).toEqual(["/api/maintenance/orders/a/close"]));
  cleanup();
  await waitFor(() => expect(posts()).toHaveLength(2));
});

it("saves a closed order that still waits when the person signs out, and says when it failed", async () => {
  await show([repair("a", "304", { ...mine, status: "resolved" })]);
  fireEvent.click(await screen.findByRole("button", { name: "Close order" }));
  await screen.findByText("Room 304 closed");
  expect(posts()).toEqual([]);
  expect(await act(saveHeldSteps)).toBe(true);
  expect(posts()).toEqual(["/api/maintenance/orders/a/close"]);
  expect(await act(saveHeldSteps)).toBe(true);
  expect(posts()).toHaveLength(1);
  cleanup(); postStatus = 409;
  await show([repair("b", "304", { ...mine, status: "resolved" })]);
  fireEvent.click(await screen.findByRole("button", { name: "Close order" }));
  await screen.findByText("Room 304 closed");
  expect(await act(saveHeldSteps)).toBe(false);
  expect((await screen.findByRole("alert")).textContent).toContain("assigned to another technician");
});

it("does not wait forever while the undo note is pointed at", async () => {
  await show([repair("a", "304", { ...mine, status: "resolved" })]);
  const button = await screen.findByRole("button", { name: "Close order" });
  vi.useRealTimers(); vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: NOW });
  await act(async () => { fireEvent.click(button); });
  fireEvent.mouseEnter(screen.getByText("Room 304 closed").closest(".shift-undo")!);
  await act(() => vi.advanceTimersByTimeAsync(UNDO_LIMIT_MS - 1000));
  expect(posts()).toEqual([]);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(posts()).toEqual(["/api/maintenance/orders/a/close"]);
});

it("shows why a step was refused and keeps the repair", async () => {
  postStatus = 409;
  await show([repair("b", "304")]);
  fireEvent.click(await screen.findByRole("button", { name: "Claim" }));
  expect((await screen.findByRole("alert")).textContent).toContain("assigned to another technician");
  expect(screen.getByRole("heading", { name: "Problem b" })).toBeTruthy();
});

it("keeps started work on the card and offers the room that is needed sooner", async () => {
  await show([repair("a", "201", { ...mine, status: "in_progress" }), repair("b", "304")]);
  expect(screen.getByRole("heading", { name: "Problem a" })).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "Switch" }));
  expect(screen.getByRole("heading", { name: "Problem b" })).toBeTruthy();
});

it("still works without the arrivals check, and never says a room has no guest", async () => {
  homeFails = true;
  const now = await show([repair("b", "304")]);
  expect(await screen.findByText(/Guest arrivals could not be checked/)).toBeTruthy();
  expect(now.getByText("Guests not checked")).toBeTruthy();
});

it("says so when nothing is left, and keeps held and other people's work apart", async () => {
  const now = await show([repair("a", "501", { ...mine, status: "waiting_parts", waiting_reason: "New pump" }), repair("b", "204", { assigned_user_id: "dan", assignee: "Dan", status: "in_progress" })]);
  expect(now.getByRole("heading", { name: "Nothing left for you to repair" })).toBeTruthy();
  expect(screen.getByRole("region", { name: "On hold" }).textContent).toContain("New pump");
  expect(screen.getByRole("region", { name: "With other technicians" }).textContent).toContain("Dan, being repaired");
  fireEvent.click(screen.getByRole("button", { name: "All repairs" }));
  expect(onOpenRepairs).toHaveBeenCalled();
});

it("puts a critical problem in a shared place on the card, before a guest arriving", async () => {
  const now = await show([repair("b", "304"), repair("gas", null, { target_label: "Kitchen", priority: "critical" }), repair("c", "201", { priority: "urgent" })]);
  expect(await now.findByRole("heading", { name: "Problem gas" })).toBeTruthy();
  expect(now.getByText("Serious problem in a shared area")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Then, floor by floor" }).textContent).toContain("Urgent priority");
});

it("offers a critical problem to someone already repairing, and lists it first", async () => {
  await show([repair("a", "304", { ...mine, status: "in_progress" }), repair("gas", null, { target_label: "Kitchen", priority: "critical" }), repair("c", "201")]);
  const route = screen.getByRole("region", { name: "Then, floor by floor" });
  await waitFor(() => expect([...route.querySelectorAll(".maintenance-stop strong")].map(item => item.textContent)).toEqual(["Shared areas", "Floor 2"]));
  expect(route.textContent).toContain("Critical problems first.");
  fireEvent.click(await screen.findByRole("button", { name: "Switch" }));
  expect(screen.getByRole("heading", { name: "Problem gas" })).toBeTruthy();
});
