// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priorityReasons, withRequestProgress } from "@/lib/housekeeping-home";
import type { ArrivalsToday } from "@/lib/housekeeping-arrivals";
import type { RecordItem } from "@/lib/types";
import type { LostStep } from "@/components/shift/shift-kit";
import HousekeepingHome from "./housekeeping-home";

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

type Feeds = { tasks?: RecordItem[]; requests?: RecordItem[] | null; inventory?: RecordItem[] | null; rooms?: RecordItem[]; arrivals?: ArrivalsToday; progress?: { status: number; body: unknown } };
const onOpenTasks = vi.fn();
const onReport = vi.fn();
const onHandOver = vi.fn<(task: RecordItem) => Promise<string | undefined>>();
const onLostStep = vi.fn<(step: LostStep) => void>();
const room = (number: string, overrides: Record<string, unknown> = {}) => ({ id: `r-${number}`, number, floor: 1, type: "Deluxe", status: "available", housekeeping: "dirty", administratively_active: true, board_state: "dirty", ...overrides }) as unknown as RecordItem;
async function show({ tasks = [task()], requests = [], inventory = [], rooms = [room("101")], arrivals = { arrivals: [], withoutRoom: 0 }, progress = { status: 200, body: { data: {} } } }: Feeds) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST") return Response.json(progress.body, { status: progress.status });
    const rows = url.includes("guest_requests") ? requests : url.includes("inventory") ? inventory : url.includes("arrivals") ? arrivals : url.includes("/rooms") ? rooms : tasks;
    return rows ? Response.json({ data: rows }) : Response.json({ error: "Unavailable" }, { status: 500 });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<HousekeepingHome userId="me" staffName="Ana Cruz" onOpenTasks={onOpenTasks} onScan={vi.fn()} onReport={onReport} onHandOver={onHandOver} onLostStep={onLostStep} />);
  await screen.findByRole("region", { name: "Do this now" });
  await waitFor(() => expect(screen.queryByText("Loading rooms…")).toBeNull());
  return fetchMock;
}
const section = (name: string) => screen.findByRole("region", { name });
const posts = (mock: Awaited<ReturnType<typeof show>>) => mock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url, init]) => [String(url), JSON.parse(String(init!.body))]);
const click = (name: string | RegExp, inside: ReturnType<typeof within> | typeof screen = screen) => fireEvent.click(inside.getByRole("button", { name }));

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); onOpenTasks.mockClear(); onHandOver.mockReset(); onLostStep.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const DONE = (damage_found: boolean) => ({ bed_and_linen: true, bathroom: true, trash: true, amenities: true, damage_found });

describe("Housekeeping home", () => {
  it("opens the selected Timeline room, keeping unrelated workers out and leaving the shift untouched", async () => {
    const mock = await show({ tasks: [
      task({ next_arrival: TODAY, next_arrival_time: "14:00" }),
      task({ id: "second", room_number: "102" }),
      task({ id: "someone-else", room_number: "103", assigned_user_id: "other" }),
    ] });
    expect(screen.getByRole("button", { name: "Brief" }).getAttribute("aria-pressed")).toBe("true");
    click("Timeline");
    const schedule = within(await section("Room care schedule"));
    expect(schedule.getByRole("button", { name: /101.*2:00 PM/ })).toBeTruthy();
    expect(schedule.queryByRole("button", { name: /103/ })).toBeNull();
    click(/102/, schedule);
    click("Room details", schedule);
    expect(await screen.findByRole("dialog", { name: /Room 102/ })).toBeTruthy();
    expect(posts(mock)).toEqual([]);
  });

  it("puts the started room first and says why it matters", async () => {
    await show({ tasks: [task({ id: "t2", room_number: "102", priority: "urgent" }), task({ status: "in_progress", next_arrival: TODAY, next_arrival_time: "14:00" })] });
    const now = within(await section("Do this now"));
    expect(now.getByText("101")).toBeTruthy();
    expect(now.getByText("Guest arrives 2:00 PM, in 4 hr")).toBeTruthy();
    click(/Open Room 102/i, within(await section("Up next")));
    expect(await screen.findByRole("dialog", { name: /Room 102/ })).toBeTruthy();
  });

  it("starts at once, then holds a finished room until the undo time or the next step", async () => {
    const mock = await show({ tasks: [task({ status: "in_progress" }), task({ id: "t2", room_number: "102" })] });
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    click("Finish room 101");
    click("No damage, finish");
    expect(await screen.findByText("Room 101 finished")).toBeTruthy();
    expect(posts(mock)).toEqual([]);
    click("Undo");
    expect(await screen.findByRole("button", { name: "Finish room 101" })).toBeTruthy();
    expect(posts(mock)).toEqual([]);
    click("Finish room 101");
    click("No damage, finish");
    fireEvent.click(await screen.findByRole("button", { name: "Start room 102" }));
    await waitFor(() => expect(posts(mock)).toEqual([
      ["/api/housekeeping/tasks/t1/complete", { checklist: DONE(false) }],
      ["/api/housekeeping/tasks/t2/start", {}]]));
  });

  it("sends a held step when the person leaves the page", async () => {
    const mock = await show({ tasks: [task({ status: "in_progress" })] });
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    click("Finish room 101");
    click("No damage, finish");
    await screen.findByRole("button", { name: "Undo" });
    cleanup();
    await waitFor(() => expect(posts(mock)).toEqual([["/api/housekeeping/tasks/t1/complete", { checklist: DONE(false) }]]));
  });

  it("tells the worker when a finished room was not saved after they left the page", async () => {
    const mock = await show({ tasks: [task({ status: "in_progress" })] });
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    click("Finish room 101");
    click("No damage, finish");
    await screen.findByRole("button", { name: "Undo" });
    const answers = [500, 500, 200];
    mock.mockImplementation(async (_input, init) => Response.json({ data: [] }, { status: init?.method === "POST" ? answers.shift() : 200 }));
    cleanup();
    await waitFor(() => expect(onLostStep).toHaveBeenCalledTimes(1));
    const step = onLostStep.mock.calls[0][0];
    expect(step.text).toBe("Room 101 finished");
    expect(step.message).toBeTruthy();
    // Trying again reports again while it still fails, then says it is saved.
    expect(await step.retry()).toBe(false);
    expect(onLostStep).toHaveBeenCalledTimes(2);
    expect(await onLostStep.mock.calls[1][0].retry()).toBe(true);
    expect(posts(mock).map(([, body]) => body)).toEqual(Array(3).fill({ checklist: DONE(false) }));
  });

  it("hands over my room and clears its ticks, but never a room nobody has", async () => {
    await show({ tasks: [task({ status: "in_progress" })] });
    onHandOver.mockResolvedValueOnce(undefined).mockResolvedValueOnce("Room 101 is now with Ben.");
    fireEvent.click(screen.getByRole("checkbox", { name: "Bathroom clean" }));
    click("Hand over");
    await waitFor(() => expect(onHandOver).toHaveBeenCalledTimes(1));
    expect((screen.getByRole("checkbox", { name: "Bathroom clean" }) as HTMLInputElement).checked).toBe(true);
    click("Hand over");
    expect(await screen.findByText("Room 101 is now with Ben.")).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "Bathroom clean" }) as HTMLInputElement).checked).toBe(false);
    cleanup();
    await show({ tasks: [task({ status: "pending", assigned_user_id: null })] });
    expect(screen.getByRole("button", { name: "Take room 101" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hand over" })).toBeNull();
  });

  it("cannot finish a room until every item is ticked", async () => {
    await show({ tasks: [task({ status: "in_progress" })] });
    fireEvent.click(screen.getByRole("checkbox", { name: "Bathroom clean" }));
    click("Finish room 101");
    const dialog = within(await screen.findByRole("dialog"));
    const finish = dialog.getByRole("button", { name: "No damage, finish" }) as HTMLButtonElement;
    expect([finish.disabled, (dialog.getByRole("button", { name: "Yes, report it" }) as HTMLButtonElement).disabled]).toEqual([true, true]);
    for (const name of ["Bed made with clean linen", "Trash removed", "Towels and amenities restocked"]) fireEvent.click(dialog.getByRole("checkbox", { name }));
    expect(finish.disabled).toBe(false);
  });

  it("reports damage first, then finishes the room", async () => {
    const mock = await show({ tasks: [task({ status: "in_progress" })] });
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    click("Finish room 101");
    click("Yes, report it");
    const dialog = within(await screen.findByRole("dialog"));
    click("Report and finish", dialog);
    expect(await dialog.findByText("Write what is wrong first.")).toBeTruthy();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Cracked mirror" } });
    click("Report and finish", dialog);
    await waitFor(() => expect(posts(mock)).toEqual([
      ["/api/housekeeping/tasks/t1/maintenance", { description: "Cracked mirror", category: "General", priority: "normal", equipment:"mirror", flags:[], idempotencyKey: expect.any(String) }],
      ["/api/housekeeping/tasks/t1/complete", { checklist: DONE(true) }]]));
  });

  it("counts readiness from the room, for every arrival, even without a task", async () => {
    await show({ tasks: [task()], rooms: [room("101"), room("102", { housekeeping: "clean", board_state: "available" }), room("103", { housekeeping: "clean", board_state: "out_of_service" })],
      arrivals: { arrivals: [{ room: "102", time: "14:00" }, { room: "101", time: "15:00" }, { room: "103", time: null }], withoutRoom: 2 } });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("My shift");
    const rooms = await section("Rooms today");
    expect(rooms.textContent).toContain("1 of 3 arriving rooms ready");
    expect(rooms.textContent).toContain("With Maintenance");
    expect(rooms.textContent).toContain("2 more arrivals have no room yet");
    expect(screen.getByText("Next guest 3:00 PM")).toBeTruthy();
  });

  it("leaves inspections to the Manager", async () => {
    await show({ tasks: [task({ status: "completed", inspection_status: "pending" }), task({ id: "t2", room_number: "102", task_type: "inspection", inspection_status: "pending", assigned_user_id: null })],
      rooms: [room("101", { housekeeping: "inspection" }), room("102", { housekeeping: "inspection" })] });
    expect((await section("Do this now")).textContent).toContain("Nothing left for you right now");
    click("By floor");
    click("Room 101: Manager checks it");
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("It had a serious repair, so the Manager checks it before a guest stays.")).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /pass|another clean/i })).toBeNull();
  });

  it("offers a report for another place, also without any task", async () => {
    await show({ tasks: [] });
    click("Report another place");
    expect(onReport).toHaveBeenCalledOnce();
  });

  it("keeps the note and reuses the key when a report could not be confirmed", async () => {
    const mock = await show({ progress: { status: 503, body: { error: "down" } } });
    click("Report a problem");
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Light is out" } });
    click("Send to Maintenance", dialog);
    await dialog.findByRole("alert");
    click("Send to Maintenance", dialog);
    await waitFor(() => expect(posts(mock)).toHaveLength(2));
    expect(posts(mock)[0]).toEqual(posts(mock)[1]);
    expect((dialog.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Light is out");
  });

  it("starts and completes my own guest requests through the progress route", async () => {
    const mock = await show({ tasks: [requestTask()], requests: [request()] });
    expect(screen.getByRole("heading", { name: "Extra towels" })).toBeTruthy();
    click("Start request");
    await waitFor(() => expect(posts(mock)).toEqual([["/api/guest-requests/g1/progress", { action: "start" }]]));
  });

  it("shows the server's reason when a request cannot be completed", async () => {
    const mock = await show({ tasks: [requestTask()], requests: [request({ status: "in_progress" })], progress: { status: 409, body: { error: "Not enough stock. Nothing was completed; correct the count or replenish before fulfillment." } } });
    click("Mark as done");
    expect((await screen.findByRole("alert")).textContent).toContain("Not enough stock");
    expect(posts(mock)).toEqual([["/api/guest-requests/g1/progress", { action: "complete" }]]);
  });

  it("leaves out other workers', other departments', unapproved and closed requests", async () => {
    await show({
      tasks: [requestTask({ assigned_user_id: "other" }), ...["g2", "g3", "g4"].map(id => requestTask({ id: `t-${id}`, guest_request_id: id }))],
      requests: [request(), request({ id: "g2", department: "maintenance" }), request({ id: "g3", approval_status: "pending" }), request({ id: "g4", status: "completed" })],
    });
    expect(screen.getByRole("heading", { name: "Nothing left for you right now" })).toBeTruthy();
  });

  it("keeps Do Not Disturb stayovers for later, with the time it was set", async () => {
    await show({ tasks: [task({ task_type: "stayover_cleaning", dnd_active: true, dnd_set_at: "2026-12-12T01:12:00Z" }), task({ id: "t2", room_number: "102", dnd_active: true })] });
    const region = await section("Holds and recleans");
    expect(region.textContent).toContain("Do Not Disturb since 9:12 AM");
    expect(region.textContent).not.toContain("Room 102"); // checkout cleaning is not held by DND
    expect(screen.getByRole("button", { name: "Start room 102" })).toBeTruthy();
  });

  it("shows the Manager's reason for unclaimed re-cleans, not a teammate's", async () => {
    const failed = { task_type: "reclean", notes: "Inspection failed: Hair in the shower drain" };
    await show({ tasks: [task({ status: "in_progress" }), task({ ...failed, id: "t2", room_number: "102", assigned_user_id: null }), task({ ...failed, id: "t3", room_number: "103", assigned_user_id: "other" })] });
    const region = await section("Up next");
    expect(region.textContent).toContain("Hair in the shower drain");
    expect(region.textContent).toContain("Unassigned");
    expect(region.textContent).not.toContain("Room 103");
  });

  it("surfaces a held repair without allowing a start, and keeps missing arrival data explicit", async () => {
    await show({ tasks: [task({ maintenance_blocked: true })], arrivals: { arrivals: [{ room: "502", time: "11:00" }], withoutRoom: 0 } });
    expect((await section("Rooms today")).textContent).toContain("Status unavailable");
    const held = within(await section("Holds and recleans"));
    expect(held.getByText(/Room 101 · Repair hold/)).toBeTruthy();
    click("Details", held);
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/Maintenance must finish/)).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /Start room/ })).toBeNull();
  });

  it("lists housekeeping supplies at or below reorder point, lowest first", async () => {
    await show({ inventory: [item({ id: "a", name: "Soap", quantity: 20 }), item(), item({ id: "b", name: "Shampoo", quantity: 0 }), item({ id: "c", name: "Pillows", quantity: 21 }), item({ id: "d", name: "Light bulbs", category: "Maintenance", quantity: 0 })] });
    const rows = within(await section("Running low")).getAllByRole("listitem").map(row => row.textContent);
    expect(rows).toEqual(["ShampooOut of stock", "Bath towels4 pcs left", "Soap20 pcs left"]);
  });

  it("keeps assigned work visible when requests and supplies fail to load", async () => {
    await show({ requests: null, inventory: null });
    expect(await screen.findByText("Could not refresh guest requests, supplies.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start room 101" })).toBeTruthy();
  });

  it("opens Tasks on the room and shows the hotel by floor", async () => {
    await show({});
    click("By floor");
    click("Room 101: On your list");
    click("Open in Tasks", within(await screen.findByRole("dialog")));
    expect(onOpenTasks).toHaveBeenCalledWith("101");
  });
});

describe("home rules", () => {
  const texts = (overrides: Record<string, unknown>) => priorityReasons(task(overrides), NOW).map(reason => `${reason.tone}: ${reason.text}`);
  it("marks an expected time that has passed as overdue", () => {
    expect(texts({ next_arrival: TODAY, next_arrival_time: "09:30" })).toEqual(["overdue: Guest was expected 9:30 AM, 30 min ago"]);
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
