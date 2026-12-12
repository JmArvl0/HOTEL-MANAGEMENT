// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priorityReasons, withRequestProgress } from "@/lib/housekeeping-home";
import type { RecordItem } from "@/lib/types";
import HousekeepingShift from "./housekeeping-shift";

const NOW = new Date("2026-12-12T02:00:00Z"); // 10:00 AM in Manila
const TODAY = "2026-12-12";
const task = (overrides: Record<string, unknown> = {}) => ({
  id: "t1", room_number: "101", room_floor: 1, task_type: "checkout_cleaning", status: "assigned", priority: "normal",
  assigned_user_id: "me", maintenance_blocked: false, created_at: "2026-12-12T00:00:00Z", notes: null, ...overrides,
}) as unknown as RecordItem;
const request = (overrides: Record<string, unknown> = {}) => ({
  id: "g1", request: "Extra towels", department: "housekeeping", approval_status: "approved", status: "open",
  due_at: null, created_at: "2026-12-12T00:00:00Z", ...overrides,
}) as unknown as RecordItem;
const item = (overrides: Record<string, unknown> = {}) => ({
  id: "i1", name: "Bath towels", category: "Linen", quantity: 4, reorder_point: 20, unit: "pcs", ...overrides,
}) as unknown as RecordItem;
const requestTask = (overrides: Record<string, unknown> = {}) => task({ id: "rt1", room_number: "205", task_type: "guest_request", guest_request_id: "g1", ...overrides });

type Feeds = { tasks?: RecordItem[]; requests?: RecordItem[] | null; inventory?: RecordItem[] | null; progress?: { status: number; body: unknown } };
const onOpenTasks = vi.fn();
async function show({ tasks = [task()], requests = [], inventory = [], progress = { status: 200, body: { data: {} } } }: Feeds) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST") return Response.json(progress.body, { status: progress.status });
    const rows = url.includes("guest_requests") ? requests : url.includes("inventory") ? inventory : tasks;
    return rows ? Response.json({ data: rows }) : Response.json({ error: "Unavailable" }, { status: 500 });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<HousekeepingShift userId="me" staffName="Ana Cruz" onOpenTasks={onOpenTasks} onStartTask={async () => {}} readiness={null} />);
  await screen.findByRole("heading", { name: "Priority tasks" });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  return fetchMock;
}
const section = (name: string) => screen.findByRole("region", { name });

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); onOpenTasks.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Housekeeper Home", () => {
  it("keeps Home to the priority list when nothing else needs attention", async () => {
    await show({});
    for (const name of ["Needs re-cleaning", "My guest requests", "Come back later", "Low supplies"])
      expect(screen.queryByRole("region", { name })).toBeNull();
  });

  it("explains every priority card, not only the first", async () => {
    await show({ tasks: [task({ next_arrival: TODAY, next_arrival_time: "14:00", priority: "high" }), task({ id: "t2", room_number: "102", priority: "urgent" })] });
    const reasons = screen.getAllByRole("list", { name: "Why this is a priority" });
    expect(reasons.map(list => list.textContent)).toEqual(["Marked urgent", "Next guest arrives today, 2:00 PM"]);
  });

  it("starts and completes my own guest requests through the progress route", async () => {
    const fetchMock = await show({ tasks: [requestTask()], requests: [request()] });
    const region = await section("My guest requests");
    expect(region.textContent).toContain("Room 205");
    fireEvent.click(within(region).getByRole("button", { name: "Start: Extra towels, room 205" }));
    expect(await screen.findByText("Request started.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/guest-requests/g1/progress", expect.objectContaining({ method: "POST", body: JSON.stringify({ action: "start" }) }));
  });

  it("shows the server's reason when a request cannot be completed", async () => {
    await show({ tasks: [requestTask()], requests: [request({ status: "in_progress" })], progress: { status: 409, body: { error: "Not enough stock. Nothing was completed; correct the count or replenish before fulfillment." } } });
    fireEvent.click(within(await section("My guest requests")).getByRole("button", { name: /^Complete:/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("Not enough stock");
  });

  it("leaves out other workers', other departments', unapproved and closed requests", async () => {
    await show({
      tasks: [requestTask({ assigned_user_id: "other" }), ...["g2", "g3", "g4"].map(id => requestTask({ id: `t-${id}`, guest_request_id: id }))],
      requests: [request(), request({ id: "g2", department: "maintenance" }), request({ id: "g3", approval_status: "pending" }), request({ id: "g4", status: "completed" })],
    });
    expect(screen.queryByRole("region", { name: "My guest requests" })).toBeNull();
  });

  it("offers Complete for a request already started from Tasks", async () => {
    const fetchMock = await show({ tasks: [requestTask({ status: "in_progress" })], requests: [request()] });
    fireEvent.click(within(await section("My guest requests")).getByRole("button", { name: "Complete: Extra towels, room 205" }));
    expect(await screen.findByText("Request completed.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/guest-requests/g1/progress", expect.objectContaining({ body: JSON.stringify({ action: "complete" }) }));
  });

  it("lists Do Not Disturb stayovers with the time it was set", async () => {
    await show({ tasks: [task({ task_type: "stayover_cleaning", dnd_active: true, dnd_set_at: "2026-12-12T01:12:00Z" }), task({ id: "t2", room_number: "102", dnd_active: true })] });
    const region = await section("Come back later");
    expect(region.textContent).toContain("Do Not Disturb since 9:12 AM");
    expect(region.textContent).not.toContain("Room 102"); // checkout cleaning is not held by DND
  });

  it("shows the inspector's reason for my re-cleans and unclaimed ones only", async () => {
    const failed = { task_type: "reclean", notes: "Inspection failed: Hair in the shower drain" };
    await show({ tasks: [task(failed), task({ ...failed, id: "t2", room_number: "102", assigned_user_id: null }), task({ ...failed, id: "t3", room_number: "103", assigned_user_id: "other" })] });
    const region = await section("Needs re-cleaning");
    expect(region.textContent).toContain("Hair in the shower drain");
    expect(within(region).getByText("Not assigned yet")).toBeTruthy();
    expect(region.textContent).not.toContain("Room 103");
  });

  it("lists housekeeping supplies at or below reorder point, lowest first", async () => {
    await show({ inventory: [item({ id: "a", name: "Soap", quantity: 20 }), item(), item({ id: "b", name: "Shampoo", quantity: 0 }), item({ id: "c", name: "Pillows", quantity: 21 }), item({ id: "d", name: "Light bulbs", category: "Maintenance", quantity: 0 })] });
    const rows = within(await section("Low supplies")).getAllByRole("listitem").map(row => row.textContent);
    expect(rows).toEqual(["ShampooOut of stock", "Bath towels4 pcs left", "Soap20 pcs left"]);
  });

  it("keeps assigned work visible when requests and supplies fail to load", async () => {
    await show({ requests: null, inventory: null });
    expect(await screen.findByText(/Couldn’t refresh guest requests and supplies/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Room 101" })).toBeTruthy();
  });
});

describe("home rules", () => {
  const texts = (overrides: Record<string, unknown>) => priorityReasons(task(overrides), NOW).map(reason => `${reason.tone}: ${reason.text}`);
  it("marks an expected time that has passed as overdue", () => {
    expect(texts({ next_arrival: TODAY, next_arrival_time: "09:30" })).toEqual(["overdue: Overdue: guest was expected today, 9:30 AM"]);
    expect(texts({ next_arrival: "2026-12-14", next_arrival_time: "09:30", next_arrival_early: true }))
      .toEqual(["info: Next guest arrives Dec 14, 9:30 AM", "attention: Early arrival, before standard check-in"]);
  });
  it("shows staff notes but not system text", () => {
    expect(texts({ notes: "Feather-free bedding" })).toEqual(["info: Note: Feather-free bedding"]);
    expect(texts({ notes: "Created from authoritative Guest Request" })).toEqual(["info: Next in your assigned work"]);
    expect(texts({ service_outcome: "late_service", service_outcome_note: "After 4 PM" })).toEqual(["attention: Guest asked for late service", "info: Note: After 4 PM"]);
  });
  it("counts a request finished from Requests as finished work", () => {
    const [done] = withRequestProgress([requestTask()], [request({ status: "completed", completed_at: "2026-12-12T01:00:00Z" })]);
    expect(done).toMatchObject({ status: "completed", completed_at: "2026-12-12T01:00:00Z" });
    expect(withRequestProgress([requestTask({ status: "in_progress" })], [request()])[0].status).toBe("in_progress");
  });
});
