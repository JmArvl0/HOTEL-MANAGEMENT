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

function openQueueOverview() {
  fireEvent.click(screen.getByText("Queue overview", { selector: "summary" }));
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
    const summary = openQueueOverview();
    // Card values are the <b> inside each article; assert by label order.
    const cards = Array.from(summary.querySelectorAll("article")).map((card) => ({
      label: card.querySelector("span")?.textContent,
      value: card.querySelector("b")?.textContent,
    }));
    expect(cards).toEqual([
      { label: "Needs attention", value: "1" },
      { label: "In progress", value: "3" },
      { label: "Waiting for inspection", value: "1" },
      { label: "Blocked by Maintenance", value: "2" },
      { label: "Completed today", value: "1" },
    ]);
  });

  it("renders valid zero counts instead of hiding cards", () => {
    renderPanel([task({ id: "t1", status: "cancelled" })]);
    const cards = Array.from(openQueueOverview().querySelectorAll("article")).map((card) => card.querySelector("b")?.textContent);
    expect(cards).toEqual(["0", "0", "0", "0", "0"]);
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
    expect(handoff.textContent).toContain("2026-12-05");
    const nextRoom = screen.getByRole("article", { name: "Room 301" });
    fireEvent.click(within(nextRoom).getByRole("button", { name: "View handoff" }));
    // The handoff remounts per room (so reclean state never carries over), so re-query it.
    const switched = screen.getByRole("region", { name: "Selected room handoff" });
    expect(within(switched).getByRole("heading", { name: "Room 301" })).toBeTruthy();
    expect(switched.textContent).toContain("Check minibar stock.");
    expect(switched.textContent).not.toContain("Replace extra pillows.");
  });

  it("brings the handoff and queue into view when switching panes on a narrow screen", () => {
    const originalMatchMedia = window.matchMedia;
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { callback(0); return 1; });
    try {
      renderPanel([task({ id: "t1", room_number: "205" }), task({ id: "t2", room_number: "301" })]);
      fireEvent.click(within(screen.getByRole("article", { name: "Room 301" })).getByRole("button", { name: "View handoff" }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
      scrollIntoView.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Back to rooms" }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    } finally {
      frame.mockRestore();
      window.matchMedia = originalMatchMedia;
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("routes handoff pass and reclean choices through Housekeeping inspection only", () => {
    const item = task({ status: "completed", inspection_status: "pending", completed_at: nowIso, room_housekeeping: "inspection" });
    const action = vi.fn();
    render(<HousekeepingQueuePanel role="housekeeping" userId="u1" items={[item]} search="" setSearch={noop}
      housekeepingAction={action} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    const handoff = screen.getByRole("region", { name: "Selected room handoff" });
    fireEvent.click(within(handoff).getByRole("button", { name: "Pass inspection" }));
    expect(action).toHaveBeenNthCalledWith(1, item, "inspect", "passed");
    // Reclean needs a reason first, then goes through the same inspection action.
    fireEvent.click(within(handoff).getByRole("button", { name: "Needs reclean" }));
    const request = within(handoff).getByRole("button", { name: "Request reclean" });
    expect(request.hasAttribute("disabled")).toBe(true);
    fireEvent.change(within(handoff).getByRole("textbox", { name: "Reason for reclean" }), { target: { value: "Bathroom mirror needs wiping" } });
    fireEvent.click(request);
    expect(action).toHaveBeenNthCalledWith(2, item, "inspect", "failed", "Bathroom mirror needs wiping");
    cleanup();
    render(<HousekeepingQueuePanel role="front_desk" userId="u1" items={[item]} search="" setSearch={noop}
      housekeepingAction={action} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    const frontDeskHandoff = screen.getByRole("region", { name: "Selected room handoff" });
    expect(within(frontDeskHandoff).queryByRole("button", { name: "Pass inspection" })).toBeNull();
    expect(within(frontDeskHandoff).queryByRole("button", { name: "Needs reclean" })).toBeNull();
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
  });

  it("keeps inspection available to Housekeeping even when another worker cleaned", () => {
    renderPanel([task({ status: "completed", assigned_user_id: "other", inspection_status: "pending", completed_at: nowIso })]);
    expect(screen.getByRole("button", { name: "Inspect" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Complete Task" })).toBeNull();
  });

  it("lets the Manager prioritize without offering cleaning execution", () => {
    const coordinate = vi.fn();
    const item = task();
    render(<HousekeepingQueuePanel role="manager" userId="u1" items={[item]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={coordinate} onViewMaintenance={noop} onViewRoom={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Prioritize" }));
    expect(coordinate).toHaveBeenCalledWith(item);
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start cleaning" })).toBeNull();
  });

  it("keeps Front Desk read-only", () => {
    render(<HousekeepingQueuePanel role="front_desk" userId="u1" items={[task()]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    expect(screen.getByText("View only")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Prioritize" })).toBeNull();
    expect(screen.getByRole("button", { name: "Room Details" })).toBeTruthy();
  });

  it("does not offer claim or start for another worker's assigned task", () => {
    renderPanel([task({ status: "assigned", assigned_user_id: "someone-else", assigned_to: "Another worker" })]);
    expect(screen.queryByRole("button", { name: "Reassign" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start cleaning" })).toBeNull();
    expect(screen.getByText("Assigned to another Housekeeping worker")).toBeTruthy();
  });

  it("does not offer completion for another worker's running task", () => {
    renderPanel([task({ status: "in_progress", assigned_user_id: "someone-else", assigned_to: "Another worker" })]);
    expect(screen.queryByRole("button", { name: "Complete Task" })).toBeNull();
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
    expect(screen.getByRole("heading", { name: "Housekeeping" })).toBeTruthy();
    const flow = screen.getByRole("list", { name: "Typical room-care path" });
    expect(flow.textContent).toContain("Pending");
    expect(flow.textContent).toContain("Ready");
    // The non-empty work group carries primary emphasis.
    expect(document.querySelector(".hk-group-primary")).toBeTruthy();
    // Complete Task leads the actions on an in-progress card.
    const card = document.querySelector(".hk-group-primary .hk-queue-card")!;
    const actions = Array.from(card.querySelectorAll("button")).map((b) => b.textContent);
    expect(actions[0]).toBe("Complete Task");
  });

  it("puts active owned rooms first, ahead of urgent assigned and unclaimed work", () => {
    renderPanel([
      task({ id: "unclaimed", priority: "urgent", room_number: "101" }),
      task({ id: "urgent-mine", priority: "urgent", status: "assigned", assigned_user_id: "u1", room_number: "102" }),
      task({ id: "active-mine", status: "in_progress", assigned_user_id: "u1", room_number: "103" }),
    ]);

    const queue = screen.getByRole("region", { name: "Room care queue" });
    const myTasks = within(queue).getByRole("region", { name: "My Tasks" });
    const attention = within(queue).getByRole("region", { name: "Needs attention" });
    const roomCards = within(myTasks).getAllByRole("article");
    expect(roomCards.map((card) => card.querySelector("header b")?.textContent)).toEqual(["Room 103", "Room 102"]);
    expect(myTasks.compareDocumentPosition(attention) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(attention).getAllByRole("button").slice(0, 2).map((button) => button.textContent)).toEqual(["Start cleaning", "Claim"]);
    expect(screen.getByText("Queue overview", { selector: "summary" }).closest("details")?.open).toBe(false);
  });

  it("filters the queue by work type and status while cards stay global", () => {
    renderPanel([
      task({ id: "t1", task_type: "checkout_cleaning", status: "pending" }),
      task({ id: "t2", task: "Stayover tidy", task_type: "stayover_cleaning", status: "in_progress", assigned_user_id: null, assigned_to: "Unassigned" }),
    ]);
    // Narrow to stayover work: only the stayover card remains listed.
    fireEvent.click(screen.getByText("Filters", { selector: "summary" }));
    fireEvent.click(screen.getByRole("button", { name: "Filter by work type" }));
    fireEvent.click(screen.getByRole("option", { name: "stayover cleaning" }));
    const queue = screen.getByRole("region", { name: "Room care queue" });
    expect(within(queue).queryByText("checkout cleaning")).toBeNull();
    expect(within(queue).getByText("stayover cleaning")).toBeTruthy();
    // Cards still describe the whole loaded queue.
    const cards = Array.from(openQueueOverview().querySelectorAll("article")).map((card) => card.querySelector("b")?.textContent);
    expect(cards).toEqual(["1", "1", "0", "0", "0"]);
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
    const cards = Array.from(openQueueOverview().querySelectorAll("article")).map((card) => card.querySelector("b")?.textContent);
    expect(cards).toEqual(["1", "0", "1", "0", "0"]);
    expect(within(screen.getByRole("region", { name: "Room care queue" })).getByText(/Showing 1 of 1 task/)).toBeTruthy();
    expect(screen.getByText(/Summary counts cover all loaded tasks/)).toBeTruthy();
  });

  it("excludes collapsed history from the visible footer count", () => {
    // The completed-today group starts collapsed: its cards are counted by
    // the queue total but not visible, so the footer reports both numbers.
    render(<HousekeepingQueuePanel
      role="housekeeping" userId="u1"
      items={[task({ id: "t1" }), task({ id: "t2", status: "completed", inspection_status: "passed", completed_at: nowIso })]}
      search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop}
    />);
    expect(within(screen.getByRole("region", { name: "Room care queue" })).getByText(/Showing 1 of 2 tasks/)).toBeTruthy();
  });

  it("does not count older completed history as rooms shown in the live queue", () => {
    const current = task({ id: "current", status: "completed", inspection_status: "pending", completed_at: nowIso });
    const history = task({ id: "history", room_number: "999", status: "completed", inspection_status: "passed", completed_at: "2020-01-01T00:00:00Z" });
    render(<HousekeepingQueuePanel role="front_desk" userId="u1" items={[current, history]} search="" setSearch={noop}
      housekeepingAction={noop} coordinate={noop} onViewMaintenance={noop} onViewRoom={noop} />);
    const queue = screen.getByRole("region", { name: "Room care queue" });
    expect(within(queue).getByRole("heading", { name: "Shared room queue 1" })).toBeTruthy();
    expect(within(queue).getByText(/Showing 1 of 1 task/)).toBeTruthy();
    expect(within(queue).queryByRole("article", { name: "Room 999" })).toBeNull();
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

  it("narrows the worker queue with a quick filter and returns to all rooms", () => {
    renderPanel([
      task({ id: "t1", room_number: "201", status: "pending" }),
      task({ id: "t2", room_number: "202", status: "completed", inspection_status: "pending", completed_at: nowIso }),
    ]);
    const queue = screen.getByRole("region", { name: "Room care queue" });
    expect(within(queue).getByRole("article", { name: "Room 201" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Awaiting inspection/ }));
    expect(within(queue).queryByRole("article", { name: "Room 201" })).toBeNull();
    expect(within(queue).getByRole("article", { name: "Room 202" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Awaiting inspection/ }));
    expect(within(queue).getByRole("article", { name: "Room 201" })).toBeTruthy();
  });

  it("points the next-priority banner at the most urgent open room", () => {
    renderPanel([
      task({ id: "calm", room_number: "301", priority: "normal" }),
      task({ id: "urgent", room_number: "302", priority: "urgent", next_arrival: "2026-12-08" }),
    ]);
    const banner = screen.getByRole("region", { name: "Next priority" });
    expect(banner.textContent).toContain("Room 302");
    expect(banner.textContent).toContain("needs to be ready for a");
    fireEvent.click(within(banner).getByRole("button", { name: "Open room 302" }));
    expect(screen.getByRole("region", { name: "Selected room handoff" }).textContent).toContain("Room 302");
  });

  it("keeps completed history collapsible and the maintenance block explicit", () => {
    renderPanel([
      task({ id: "t1", status: "completed", inspection_status: "passed", completed_at: nowIso }),
      task({ id: "t2", task: "Stayover tidy", maintenance_blocked: true }),
    ]);
    // Completed-today starts collapsed behind its toggle (task text lives in
    // the card body, so assert on the section's content, not a bare text node).
    const completedSection = () => screen.getByRole("region", { name: "Completed today" });
    expect(completedSection().textContent).not.toContain("Turnover clean");
    const toggle = screen.getByRole("button", { name: /Completed today/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(completedSection().textContent).toContain("Turnover clean");
    // Blocked work names the blocker (card + section) and links the work order.
    expect(within(openQueueOverview()).getByText("Blocked by Maintenance")).toBeTruthy();
    expect(screen.getByRole("button", { name: "View work order" })).toBeTruthy();
  });
});
