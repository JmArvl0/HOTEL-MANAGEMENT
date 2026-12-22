// @vitest-environment jsdom
// Haven Team: counts match the board, unassigned work is visible, failures never read as "no staff".
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import StaffDutyPanel from "./staff-duty-panel";
import { STAFF_DUTY_BASIS_NOTE, deriveStaffDuty, hotelTodayKey } from "@/lib/staff-duty";

if (!window.matchMedia) Object.assign(window, { matchMedia: (query: string) => ({ matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) });

const today = hotelTodayKey();
const task = (id: string, room: string, status: string, owner?: string, priority = "normal", completed_at?: string) =>
  ({ id, room_number: room, task: "Checkout clean", status, assigned_user_id: owner, priority, completed_at });
const board = (tasks = [
  task("T1", "305", "pending", undefined, "urgent"), task("T2", "212", "pending"),
  task("T3", "301", "in_progress", "ana"), task("T4", "302", "pending", "ana"), task("T5", "303", "pending", "ana"),
  task("T6", "304", "completed", "ana", "normal", `${today}T10:00:00+08:00`),
]) => ({ generatedAt: `${today}T08:00:00Z`, databaseMode: "demo" as const, basisNote: STAFF_DUTY_BASIS_NOTE, today, ...deriveStaffDuty({
  today, housekeepingTasks: tasks,
  accounts: [{ id: "ana", name: "Ana Cruz", role: "housekeeping" }, { id: "lito", name: "Lito Galang", role: "housekeeping" },
    { id: "carlo", name: "Carlo Diaz", role: "maintenance" }, { id: "mia", name: "Mia Reyes", role: "front_desk" }],
  maintenanceOrders: tasks.length ? [{ id: "MWO-1", room_number: "407", issue: "AC not cooling", status: "assigned", assigned_user_id: "carlo", priority: "critical" }] : [],
  openCashShifts: [{ staff_user_id: "mia", location: "Main desk" }],
}) });
function serve(duty: unknown = board(), workforce?: unknown) {
  const fetcher = vi.fn(async (url: string) => {
    const data = String(url).includes("workforce") ? workforce : duty;
    return data ? Response.json({ data }) : Response.json({ error: "x" }, { status: 503 });
  });
  vi.stubGlobal("fetch", fetcher); return fetcher;
}
const show = async (onOpenWork = vi.fn()) => { render(<StaffDutyPanel onOpenWork={onOpenWork} />); await screen.findByText("Team board"); return onOpenWork; };
const lanes = () => within(screen.getByRole("region", { name: "Team board" }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Haven Team", () => {
  it("shows the same number of tiles as every count", async () => {
    serve(); await show();
    expect(screen.getByText("finished, 7 still open").parentElement?.textContent).toContain("1finished");
    for (const [name, kind, total] of [["In progress", "now", 2], ["Assigned, waiting", "wait", 3], ["No one assigned", "open", 2]] as const) {
      const key = within(screen.getByRole("group", { name: "Show only" })).getByRole("button", { name: new RegExp(name) });
      expect(key.textContent).toContain(String(total));
      fireEvent.click(key);
      expect(document.querySelectorAll(".ht-tile")).toHaveLength(total);
      expect(document.querySelectorAll(`.ht-tile[data-kind=${kind}]`)).toHaveLength(total);
      fireEvent.click(key);
    }
  });

  it("leads with urgent unassigned work, suggests the least loaded teammate and opens that room", async () => {
    serve(); const open = await show();
    const next = within(screen.getByRole("region", { name: "Do next" })).getAllByRole("button");
    expect(next.map(row => row.querySelector("strong")?.textContent)).toEqual(["Room 305 needs someone", "Room 212 needs someone", "Room 407 has not started", "Ana Cruz has the most work"]);
    const detail = within(screen.getByRole("region", { name: "Room 305" }));
    expect(detail.getAllByRole("listitem").map(row => row.querySelector("strong")?.textContent)).toEqual(["Lito Galang", "Ana Cruz"]);
    expect(detail.getByText("Confirm they are on shift first")).toBeTruthy();
    fireEvent.click(detail.getByRole("button", { name: "Assign in Housekeeping" }));
    expect(open).toHaveBeenCalledWith("housekeeping_tasks", "305");
  });

  it("opens a maintenance order by its own id", async () => {
    serve(); const open = await show();
    fireEvent.click(lanes().getByRole("button", { name: /Room 407/ }));
    fireEvent.click(screen.getByRole("button", { name: "Open in Maintenance" }));
    expect(open).toHaveBeenCalledWith("maintenance_orders", "MWO-1");
  });

  it("does not suggest someone whose received shift says they are away", async () => {
    const receivedAt = new Date().toISOString();
    serve(board(), { generatedAt: receivedAt, receiverConfigured: true, staff: [{ userId: "lito", status: "off_duty", receivedAt, observedAt: receivedAt, validUntil: new Date(Date.now() + 600_000).toISOString() }] });
    await show();
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Room 305" })).queryByText("Lito Galang")).toBeNull());
  });

  it("shows a person's work and never calls idle staff off duty", async () => {
    serve(); await show();
    fireEvent.click(lanes().getByRole("button", { name: /Ana Cruz/ }));
    expect(within(screen.getByRole("region", { name: "Ana Cruz" })).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(lanes().getByRole("button", { name: /Lito Galang/ }));
    expect(screen.getByText(/This does not mean off duty/)).toBeTruthy();
    expect(screen.getByText(STAFF_DUTY_BASIS_NOTE)).toBeTruthy();
  });

  it("searches by room, then recovers from no match", async () => {
    serve(); await show();
    const box = screen.getByRole("searchbox", { name: "Find a name or room" });
    fireEvent.change(box, { target: { value: "302" } });
    await waitFor(() => expect(document.querySelectorAll(".ht-tile")).toHaveLength(1));
    fireEvent.change(box, { target: { value: "zzz" } });
    fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(document.querySelectorAll(".ht-tile")).toHaveLength(7));
  });

  it("says what is clear when nothing waits", async () => {
    serve(board([])); await show();
    expect(screen.getByText("Nothing is waiting on you")).toBeTruthy();
  });

  it("shows no numbers after a failed first check", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "x" }, { status: 503 })));
    render(<StaffDutyPanel onOpenWork={vi.fn()} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Team board")).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("keeps the last board and says so when a refresh fails", async () => {
    serve(); await show();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "x" }, { status: 503 })));
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect((await screen.findByRole("status")).textContent).toContain("Could not refresh");
    expect(document.querySelectorAll(".ht-tile")).toHaveLength(7);
  });
});
