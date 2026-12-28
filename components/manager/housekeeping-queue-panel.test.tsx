// @vitest-environment jsdom
// Summary and work-order regressions for the Housekeeping queue.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import HousekeepingQueuePanel, { groupQueueTask } from "./housekeeping-queue-panel";
import type { RecordItem } from "@/lib/types";
vi.mock("./workforce-panel", () => ({ default: () => <div>Workforce connection details</div> }));

const noop = () => {};
// The panel derives "today" from the real clock (Asia/Manila); the test must
// use the same derivation so completed-today rows land in that group.
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
const nowIso = new Date().toISOString();

const task = (overrides: Record<string, unknown> = {}): RecordItem => ({
  id: "t1", room_number: "101", room_type: "Deluxe King", task_type: "checkout_cleaning", task: "Turnover clean",
  status: "pending", priority: "normal", assigned_user_id: null, assigned_to: "Unassigned", maintenance_blocked: false,
  inspection_status: "none", room_housekeeping: "dirty", created_at: "2026-09-23T02:00:00Z", room_id: "rm1", room_status: "dirty",
  ...overrides,
} as RecordItem);

function renderPanel(items: RecordItem[], role: "housekeeping" | "manager" = "housekeeping") {
  render(<HousekeepingQueuePanel
    role={role} userId="u1" items={items} search="" setSearch={noop}
    housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop}
  />);
}

function queueSummary() {
  return screen.getByRole("group", { name: "Housekeeping summary" });
}

afterEach(cleanup);

describe("HousekeepingQueuePanel summary cards", () => {
  it("counts active work even when it appears in My Tasks or Blocked by Maintenance", () => {
    const items = [
      task(), // pending, unassigned → needs_attention
      task({ id: "t2", status: "in_progress" }), // → in_progress
      task({ id: "t3", status: "completed", inspection_status: "pending", completed_at: nowIso }), // → waiting_inspection
      task({ id: "t4", maintenance_blocked: true }), // → blocked
      task({ id: "t5", status: "completed", inspection_status: "passed", completed_at: nowIso }), // → completed_today
      task({ id: "t6", status: "cancelled" }), // grouped null — never counted
      task({ id: "t7", status: "in_progress", assigned_user_id: "u1" }), // → my_tasks
      task({ id: "t8", status: "in_progress", maintenance_blocked: true }), // → blocked
    ];
    // Sanity: the grouping itself puts each item where the test claims.
    const groups = items.map((item) => groupQueueTask(item, "u1", TODAY));
    expect(groups).toEqual(["needs_attention", "in_progress", "waiting_inspection", "blocked", "completed_today", null, "my_tasks", "blocked"]);
    renderPanel(items);
    const summary = queueSummary();
    const cards = within(summary).getAllByRole("button").map(card => ({
      label: card.querySelector("span")?.textContent, value: card.querySelector("b")?.textContent,
    }));
    expect(cards).toEqual([
      { label: "Urgent", value: "0" },
      { label: "Arrivals due", value: "0" },
      { label: "In progress", value: "3" },
      { label: "Inspections", value: "1" },
    ]);
    expect(screen.getByText("1 completed today")).toBeTruthy();
    fireEvent.click(within(summary).getByText("In progress"));
    expect(screen.getByText("Showing 3 of 3 tasks")).toBeTruthy();
  });

  it("counts blocked rooms like the dashboard, also when the room's cleaning is finished", async () => {
    // Seen live: the cleaning of a blocked room was done, so no open task was on hold and the header said 0.
    const items = [task({ status: "completed", completed_at: nowIso, maintenance_blocked: true }), task({ id: "t2", room_number: "102" })];
    const props = { role: "housekeeping" as const, userId: "u1", items, search: "", setSearch: noop, housekeepingAction: noop, coordinate: noop, onViewMaintenance: noop, onViewRoom: noop };
    const { rerender } = render(<HousekeepingQueuePanel {...props} blockedRooms={1} />);
    expect(screen.getByText("1 room on maintenance hold · 1 completed today")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Room care filter/ }));
    expect(await screen.findByRole("option", { name: "Maintenance holds (1)" })).toBeTruthy();
    // Two rooms can be blocked with no task at all.
    rerender(<HousekeepingQueuePanel {...props} items={[]} blockedRooms={2} />);
    expect(screen.getByText("2 rooms on maintenance hold · 0 completed today")).toBeTruthy();
  });

  it("renders valid zero counts instead of hiding cards", () => {
    renderPanel([task({ id: "t1", status: "cancelled" })]);
    const cards = Array.from(queueSummary().querySelectorAll("button")).map((card) => card.querySelector("b")?.textContent);
    expect(cards).toEqual(["0", "0", "0", "0"]);
  });
});

describe("HousekeepingQueuePanel workspace", () => {
  it("puts the room workspace before optional workforce details for Front Desk", () => {
    render(<HousekeepingQueuePanel role="front_desk" userId="u1" items={[task()]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    const workspace = screen.getByRole("region", { name: "Room care queue" });
    const workforce = screen.getByText("Workforce connection details").closest("details");
    expect(workforce?.open).toBe(false);
    expect(workspace.compareDocumentPosition(workforce as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Workforce availability", { selector: "summary" })).toBeTruthy();
  });

  it("shows the selected room's live handoff and switches it from the queue", () => {
    const first = task({ id: "t205", room_number: "205", notes: "Replace extra pillows.", next_arrival: "2026-12-05" });
    const second = task({ id: "t301", room_number: "301", notes: "Check minibar stock.", next_arrival: "2026-12-06" });
    renderPanel([first, second]);
    const handoff = screen.getByRole("region", { name: "Selected room handoff" });
    expect(within(handoff).getByRole("heading", { name: "Room 205" })).toBeTruthy();
    expect(handoff.textContent).toContain("Replace extra pillows.");
    expect(handoff.textContent).toContain("Dec 5");
    fireEvent.click(within(screen.getByRole("region", { name: "Room care queue" })).getByText("Room 301"));
    expect(within(handoff).getByRole("heading", { name: "Room 301" })).toBeTruthy();
    expect(handoff.textContent).toContain("Check minibar stock.");
    expect(handoff.textContent).not.toContain("Replace extra pillows.");
  });

  it("shares selection across pages and Focus controls and keeps it after a reorder", () => {
    const items = Array.from({ length: 8 }, (_, i) => task({ id: "t" + i, room_number: String(301 + i) }));
    const props = { role: "manager" as const, userId: "u1", items, search: "", setSearch: noop,
      housekeepingAction: noop, coordinate: noop, onViewMaintenance: noop, onViewRoom: noop };
    const { rerender } = render(<HousekeepingQueuePanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Next page of tasks" }));
    expect(screen.getByRole("heading", { name: "Room 306" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous task" }));
    expect(screen.getByRole("heading", { name: "Room 305" })).toBeTruthy();
    rerender(<HousekeepingQueuePanel {...props} items={[...items].reverse()} />);
    expect(screen.getByRole("heading", { name: "Room 305" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Jump to task" }));
    fireEvent.click(screen.getByRole("option", { name: /Room 302/ }));
    expect(screen.getByRole("heading", { name: "Room 302" })).toBeTruthy();
  });
  it("lets only the Manager pass or fail an inspection", () => {
    const item = task({ status: "completed", inspection_status: "pending", completed_at: nowIso, room_housekeeping: "inspection" });
    const action = vi.fn();
    render(<HousekeepingQueuePanel role="manager" userId="u1" items={[item]} search="" setSearch={noop}
      housekeepingAction={action} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    const handoff = screen.getByRole("region", { name: "Selected room handoff" });
    fireEvent.click(within(handoff).getByRole("button", { name: "Pass inspection" }));
    fireEvent.click(within(handoff).getByRole("button", { name: "Fail / reclean" }));
    expect(action).toHaveBeenNthCalledWith(1, item, "inspect", "passed");
    expect(action).toHaveBeenNthCalledWith(2, item, "inspect", "failed");
    for (const role of ["housekeeping", "front_desk"] as const) {
      cleanup();
      render(<HousekeepingQueuePanel role={role} userId="u1" items={[item]} search="" setSearch={noop}
        housekeepingAction={action} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
      const other = screen.getByRole("region", { name: "Selected room handoff" });
      expect(other.textContent).toContain("Waiting for the Manager");
      expect(within(other).queryByRole("button", { name: "Pass inspection" })).toBeNull();
      expect(within(other).queryByRole("button", { name: "Fail / reclean" })).toBeNull();
    }
  });

  it("shows the inspection opened after a repair to the Manager", () => {
    const item = task({ task_type: "inspection", status: "assigned", inspection_status: "pending", room_housekeeping: "inspection" });
    expect(groupQueueTask(item, "u1", TODAY)).toBe("waiting_inspection");
    renderPanel([item], "manager");
    expect(screen.getByRole("button", { name: "Pass inspection" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Update impact" })).toBeNull();
  });

  it("shows a cleaned room that needed no inspection as Ready", () => {
    renderPanel([task({ status: "completed", inspection_status: "not_required", room_housekeeping: "clean", room_status: "available", completed_at: nowIso })]);
    expect(screen.getByRole("region", { name: "Room readiness" }).textContent).toContain("Ready for Front Desk");
    const steps = screen.getByRole("list", { name: "Room turnover progress" });
    expect(steps.textContent).not.toContain("Inspection");
    expect(steps.querySelectorAll('[data-state="done"]')).toHaveLength(3);
  });

  it("never presents a maintenance-held room as ready after inspection", () => {
    const released = task({ status: "completed", inspection_status: "passed", room_housekeeping: "clean", room_status: "available", completed_at: nowIso });
    renderPanel([released]);
    expect(screen.getByRole("region", { name: "Room readiness" }).textContent).toContain("Ready for Front Desk");
    expect(screen.getByRole("list", { name: "Room turnover progress" }).querySelectorAll('[data-state="done"]')).toHaveLength(4);
    cleanup();
    renderPanel([task({ ...released, maintenance_blocked: true })]);
    const handoff = screen.getByRole("region", { name: "Selected room handoff" });
    expect(within(handoff).getByRole("region", { name: "Room readiness" }).textContent).toContain("Repair blocks room release");
    expect(handoff.textContent).not.toContain("Ready for Front Desk");
    expect(within(handoff).queryByRole("list", { name: "Room turnover progress" })).toBeNull();
  });

  it("lets the Manager inspect whoever cleaned, without offering the cleaning", () => {
    renderPanel([task({ status: "completed", assigned_user_id: "other", inspection_status: "pending", completed_at: nowIso })], "manager");
    expect(screen.getByRole("button", { name: "Pass inspection" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Complete cleaning" })).toBeNull();
  });

  it("lets the Manager prioritize without offering cleaning execution", () => {
    const coordinate = vi.fn();
    const item = task();
    render(<HousekeepingQueuePanel role="manager" userId="u1" items={[item]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={coordinate} onViewMaintenance={noop} onViewRoom={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Update impact" }));
    expect(coordinate).toHaveBeenCalledWith(item);
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start cleaning" })).toBeNull();
  });

  it("keeps Front Desk read-only", () => {
    render(<HousekeepingQueuePanel role="front_desk" userId="u1" items={[task()]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    expect(screen.getByText("View only")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Update impact" })).toBeNull();
    expect(screen.getByRole("button", { name: "Room Details" })).toBeTruthy();
  });

  it("does not offer claim or start for another worker's assigned task", () => {
    renderPanel([task({ status: "assigned", assigned_user_id: "someone-else", assigned_to: "Another worker" })]);
    expect(screen.queryByRole("button", { name: "Reassign" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start cleaning" })).toBeNull();
    expect(screen.getByText("Assigned to another Housekeeping worker")).toBeTruthy();
  });

  it("lets a worker hand over only their own task, and the Manager or Owner move anyone's", () => {
    const names = (role: "housekeeping" | "manager" | "owner" | "front_desk", overrides: Record<string, unknown>) => {
      const onHandOver = vi.fn();
      render(<HousekeepingQueuePanel role={role} userId="u1" items={[task(overrides)]} search="" setSearch={noop} onHandOver={onHandOver}
        housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
      const button = screen.queryByRole("button", { name: /^(Hand over|Reassign)$/ });
      if (button) { fireEvent.click(button); expect(onHandOver).toHaveBeenCalledWith(expect.objectContaining({ id: "t1" })); }
      const name = button?.textContent ?? null;
      cleanup();
      return name;
    };
    const mine = { status: "in_progress", assigned_user_id: "u1" }, theirs = { status: "in_progress", assigned_user_id: "u2" };
    expect([names("housekeeping", mine), names("housekeeping", theirs), names("manager", theirs), names("owner", theirs), names("front_desk", theirs)])
      .toEqual(["Hand over", null, "Reassign", "Reassign", null]);
    // Nobody has it yet, or it is already done.
    expect([names("manager", {}), names("manager", { ...theirs, status: "completed" })]).toEqual([null, null]);
  });

  it("does not offer completion for another worker's running task", () => {
    renderPanel([task({ status: "in_progress", assigned_user_id: "someone-else", assigned_to: "Another worker" })]);
    expect(screen.queryByRole("button", { name: "Complete cleaning" })).toBeNull();
  });

  it("opens the work order for the blocked room selected by the worker", () => {
    const openWorkOrder = vi.fn();
    const item = task({ maintenance_blocked: true });
    render(<HousekeepingQueuePanel role="housekeeping" userId="u1" items={[item]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={openWorkOrder} onViewRoom={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "View work order" }));
    expect(openWorkOrder).toHaveBeenCalledWith(item);
  });

  it("filters rooms by recorded floor without changing the shift totals", () => {
    renderPanel([
      task({ id: "first", room_floor: 1, room_number: "101" }),
      task({ id: "third", room_floor: 3, room_number: "301" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Filter by floor" }));
    fireEvent.click(screen.getByRole("option", { name: "Floor 3" }));
    const queue = screen.getByRole("region", { name: "Room care queue" });
    expect(within(queue).getByText("Room 301")).toBeTruthy();
    expect(within(queue).queryByText("Room 101")).toBeNull();
    expect(queueSummary().querySelector("button b")?.textContent).toBe("0");
    expect(screen.getByText("1 of 2 tasks")).toBeTruthy();
  });

  it("keeps the current worker's cleaning controls connected to the selected task", () => {
    const action = vi.fn();
    const item = task({ status: "assigned", assigned_user_id: "u1" });
    render(<HousekeepingQueuePanel role="housekeeping" userId="u1" items={[item]} search="" setSearch={noop}
      housekeepingAction={action} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Start cleaning" }));
    expect(action).toHaveBeenCalledWith(item, "start");
  });

  it("renders the hero, the typical-path legend, and prominent active work", () => {
    renderPanel([task({ status: "in_progress", assigned_user_id: "u1" })]);
    expect(screen.getByRole("heading", { name: "Tasks" })).toBeTruthy();
    const flow = screen.getByRole("list", { name: "Room turnover progress" });
    expect(flow.textContent).toContain("Pending");
    expect(flow.textContent).toContain("Ready");
    expect(flow.querySelector('[aria-current="step"]')?.textContent).toBe("Cleaning");
    const detail = screen.getByRole("region", { name: "Room readiness" });
    expect(within(detail).getAllByRole("button")[0].textContent).toBe("Complete cleaning");
    const check = within(detail).getByRole("checkbox", { name: "Bathroom clean" });
    expect(check.compareDocumentPosition(within(detail).getByRole("button", { name: "Complete cleaning" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts active owned rooms first, ahead of urgent assigned and unclaimed work", () => {
    renderPanel([
      task({ id: "unclaimed", priority: "urgent", room_number: "101" }),
      task({ id: "urgent-mine", priority: "urgent", status: "assigned", assigned_user_id: "u1", room_number: "102" }),
      task({ id: "active-mine", status: "in_progress", assigned_user_id: "u1", room_number: "103" }),
    ]);

    const queue = screen.getByRole("region", { name: "Room care queue" });
    expect(within(queue).getAllByText(/^Room \d+/).map(el => el.textContent)).toEqual(["Room 103", "Room 102", "Room 101"]);
    fireEvent.click(within(queue).getByText("Room 101"));
    const detail = screen.getByRole("region", { name: "Room readiness" });
    expect(within(detail).getAllByRole("button").slice(0, 2).map(button => button.textContent)).toEqual(["Start cleaning", "Claim"]);
  });

  it("filters the queue by work type and status while cards stay global", () => {
    renderPanel([
      task({ id: "t1", task_type: "checkout_cleaning", status: "pending" }),
      task({ id: "t2", task: "Stayover tidy", task_type: "stayover_cleaning", status: "in_progress", assigned_user_id: null, assigned_to: "Unassigned" }),
    ]);
    // Narrow to stayover work: only the stayover card remains listed.
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Filter by work type" }));
    fireEvent.click(screen.getByRole("option", { name: "stayover cleaning" }));
    const queue = screen.getByRole("region", { name: "Room care queue" });
    expect(within(queue).queryByText("checkout cleaning")).toBeNull();
    expect(within(queue).getByText("stayover cleaning")).toBeTruthy();
    // Cards still describe the whole loaded queue.
    const cards = Array.from(queueSummary().querySelectorAll("button")).map((card) => card.querySelector("b")?.textContent);
    expect(cards).toEqual(["0", "0", "1", "0"]);
  });

  it("counts the summary from the full load even when the queue arrives pre-filtered", () => {
    // Regression (QA BUG-005): "Waiting for inspection 1" beside a queue
    // showing other totals looked contradictory. The cards describe allItems;
    // the queue (and its footer) describe items.
    const full = [
      task({ id: "t1", task_type: "checkout_cleaning", status: "pending" }),
      task({ id: "t2", status: "completed", inspection_status: "pending", completed_at: nowIso }),
    ];
    render(<HousekeepingQueuePanel
      role="housekeeping" userId="u1" items={[full[1]]} allItems={full} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop}
    />);
    const cards = Array.from(queueSummary().querySelectorAll("button")).map((card) => card.querySelector("b")?.textContent);
    expect(cards).toEqual(["0", "0", "0", "1"]);
    expect(within(screen.getByRole("region", { name: "Room care queue" })).getByText(/Showing 1 of 1 task/)).toBeTruthy();
    expect(screen.getByText("1 of 2 tasks")).toBeTruthy();
  });

  it("uses only active tasks in the arrivals and priority filters", () => {
    renderPanel([task({ priority: "high", next_arrival: TODAY }), task({ id: "t2", room_number: "201", status: "completed", inspection_status: "passed", completed_at: nowIso, next_arrival: TODAY })]);
    const cards = within(queueSummary());
    for (const filter of ["Urgent", "Arrivals due"]) {
      fireEvent.click(cards.getByText(filter));
      expect(screen.getByText("Showing 1 of 1 tasks")).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Room 101" })).toBeTruthy();
    }
  });

  it("does not count older completed history as rooms shown in the live queue", () => {
    const current = task({ id: "current", status: "completed", inspection_status: "pending", completed_at: nowIso });
    const history = task({ id: "history", room_number: "999", status: "completed", inspection_status: "passed", completed_at: "2020-01-01T00:00:00Z" });
    render(<HousekeepingQueuePanel role="front_desk" userId="u1" items={[current, history]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    const queue = screen.getByRole("region", { name: "Room care queue" });
    expect(within(queue).getByRole("heading", { name: "Room care queue" })).toBeTruthy();
    expect(within(queue).getByText(/Showing 1 of 1 task/)).toBeTruthy();
    expect(within(queue).queryByText("Room 999")).toBeNull();
  });

  it("links to Guest Requests with the live open count and no duplicate actions", () => {
    const open = vi.fn();
    render(<HousekeepingQueuePanel
      role="housekeeping" userId="u1" items={[task()]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop}
      guestRequestOpen={4} onOpenGuestRequests={open}
    />);
    const strip = screen.getByRole("region", { name: "Guest service requests" });
    expect(strip.textContent).toContain("4 open");
    expect(within(strip).queryByRole("button", { name: "Start" })).toBeNull();
    expect(within(strip).queryByRole("button", { name: "Complete" })).toBeNull();
    fireEvent.click(within(strip).getByRole("button", { name: "Open Guest Requests" }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("hides the guest strip without a navigator and for other roles", () => {
    renderPanel([task()]);
    expect(screen.queryByRole("region", { name: "Guest service requests" })).toBeNull();
    cleanup();
    render(<HousekeepingQueuePanel
      role="manager" userId="u1" items={[task()]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop}
      guestRequestOpen={4} onOpenGuestRequests={noop}
    />);
    expect(screen.queryByRole("region", { name: "Guest service requests" })).toBeNull();
  });

  it("filters completed history and keeps the maintenance hold explicit", () => {
    renderPanel([
      task({ id: "t1", status: "completed", inspection_status: "passed", completed_at: nowIso }),
      task({ id: "t2", task: "Stayover tidy", maintenance_blocked: true }),
    ]);
    expect(screen.getByRole("button", { name: "View work order" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Room care filter" }));
    fireEvent.click(screen.getByRole("option", { name: /Completed today/ }));
    expect(screen.getByText("Turnover clean")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "View work order" })).toBeNull();
  });

  it("keeps completion checks with the individual room until staff confirm", () => {
    const action = vi.fn();
    const items = [task({status: "in_progress"}), task({id: "other", room_number: "102", status: "in_progress"})];
    render(<HousekeepingQueuePanel role="housekeeping" userId="u1" items={items} search="" setSearch={noop}
      housekeepingAction={action} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    const bathroom = () => screen.getByRole<HTMLInputElement>("checkbox", {name: "Bathroom clean"});
    fireEvent.click(bathroom());
    fireEvent.click(screen.getByRole("button", { name: "Next task" }));
    expect(bathroom().checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Previous task" }));
    expect(bathroom().checked).toBe(true);
    expect(action).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Complete cleaning" }));
    expect(action).toHaveBeenCalledWith(items[0], "complete", { bathroom: true });
  });
});

describe("Room care layouts", () => {
  it("keeps the selected room and its own checks through Floors, Focus and Split", () => {
    renderPanel([
      task({ id:"a", room_number:"101", status:"in_progress", room_floor:null }),
      task({ id:"b", room_number:"214", status:"in_progress", room_floor:2 }),
    ]);
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.getByRole("button", { name:"Split", pressed:true })).toBeTruthy();
    press(/Room 214/);
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    press("Floors");
    expect(screen.getByText("No floor set")).toBeTruthy();
    expect(screen.getByText("Floor 2")).toBeTruthy();
    press(/Room 101/);
    expect((within(screen.getByRole("dialog")).getAllByRole("checkbox")[0] as HTMLInputElement).checked).toBe(false);
    fireEvent.keyDown(document, { key:"Escape" });
    press(/Room 214/);
    expect((within(screen.getByRole("dialog")).getAllByRole("checkbox")[0] as HTMLInputElement).checked).toBe(true);
    fireEvent.keyDown(document, { key:"Escape" });
    press("Focus");
    expect(screen.getByRole("heading", { name:"Room 214" })).toBeTruthy();
    press("Split");
    expect((screen.getAllByRole("checkbox")[0] as HTMLInputElement).checked).toBe(true);
  });

  it("opens Focus on phones, with the same room available in the Split sheet", () => {
    vi.stubGlobal("matchMedia", () => ({ matches:true, addEventListener:noop, removeEventListener:noop }));
    try {
      renderPanel([task()]);
      expect(screen.getByRole("button", { name:"Focus", pressed:true })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name:"Split" }));
      fireEvent.click(screen.getByRole("button", { name:/Room 101/ }));
      expect(within(screen.getByRole("dialog")).getByRole("button", { name:"Start cleaning" })).toBeTruthy();
    } finally { vi.unstubAllGlobals(); }
  });

  it("keeps a manager from inspecting an occupied room in Floors", () => {
    renderPanel([task({ room_status:"occupied", status:"completed", inspection_status:"pending" })], "manager");
    fireEvent.click(screen.getByRole("button", { name:"Floors" }));
    fireEvent.click(screen.getByRole("button", { name:/Room 101/ }));
    const detail = within(screen.getByRole("dialog"));
    expect(detail.getByText(/Wait until the room is vacant/)).toBeTruthy();
    expect(detail.queryByRole("button", { name:/Pass inspection|Fail \/ reclean/ })).toBeNull();
  });
});
