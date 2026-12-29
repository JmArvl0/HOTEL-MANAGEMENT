// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { OwnerOversight } from "./owner-oversight";
import { oversightSnapshot, type OperatingInput } from "@/lib/owner-oversight";

const today = "2026-12-21";
const input: OperatingInput = {
  today, timeZone: "Asia/Manila", now: Date.parse(today + "T06:00:00Z"), careMinutes: 180, requestMinutes: 60,
  rooms: [{ id: "r", number: "305", floor: 3, type: "Garden Twin", status: "available", housekeeping: "dirty" }],
  stays: [{ id: "s", room_id: "r", room_type: "Garden Twin", check_in: today, check_out: "2026-12-24",
    expected_arrival: "16:00", confirmation_number: "H-201", status: "confirmed" }],
  orders: [{ id: "o", room_id: "r", room_number: "305", created_at: today + "T05:00:00Z", issue: "Air conditioning", status: "assigned",
    severity: "critical", priority: "normal", serviceability_impact: "blocked" }],
  tasks: Array.from({ length: 24 }, (_, i) => ({ id: String(i), room_id: i ? null : "r", room_number: i ? String(400+i) : "305",
    task: "Turnover", priority: "normal", status: "assigned", created_at: today + "T01:00:00Z" })),
  requests: [], supplies: [{ id: "i", name: "Bath towels", unit: "pcs", quantity: 4, reorder_point: 6 }],
};
const data = { ...oversightSnapshot(input), management: { pending: 3, owner: 1 }, accounting: { outstanding: 2300, refunds: 1200 } };
const props = { data, busy: false, error: "", refresh: vi.fn(), open: vi.fn() };
afterEach(cleanup);

describe("Haven Oversight", () => {
  it("opens on the affected room's verified floor and remembers the floor when switching to Watch and back", () => {
    const snapshot = oversightSnapshot({ ...input, rooms: [
      { ...input.rooms[0], id: "ground", number: "G1", floor: 0, housekeeping: "clean" },
      input.rooms[0],
      { ...input.rooms[0], id: "unknown", number: "601", floor: null },
    ] });
    render(<OwnerOversight {...props} data={{ ...data, ...snapshot }} mode="operations" />);
    const layout = within(screen.getByRole("group", { name: "Oversight layout" }));
    const map = layout.getByRole("button", { name: "Floor map", pressed: true });
    const floors = within(screen.getByRole("group", { name: "Floor" }));
    const selected = floors.getByRole("button", { name: "Floor 3", pressed: true });
    expect(screen.getByRole("button", { name: /Room 305 · Blocked · Needs attention/, pressed: true })).toBeTruthy();
    expect(within(screen.getByRole("complementary")).getByRole("heading", { name: "Air conditioning" })).toBeTruthy();
    fireEvent.keyDown(selected, { key: "ArrowLeft" });
    expect(floors.getByRole("button", { name: "Floor 0", pressed: true })).toBeTruthy();
    fireEvent.click(floors.getByRole("button", { name: "No floor set" }));
    expect(screen.queryByText("Floor 6")).toBeNull();
    fireEvent.click(layout.getByRole("button", { name: "Watch" }));
    expect(screen.queryByRole("region", { name: "Rooms by floor" })).toBeNull();
    fireEvent.click(map);
    expect(screen.getByRole("button", { name: /Room 601 · Room care/, pressed: true })).toBeTruthy();
  });

  it("groups open department work by room, navigates linked details, and keeps the department read-only", () => {
    const snapshot = oversightSnapshot({ ...input, stays: [...input.stays, { ...input.stays[0], id: "second" }] });
    render(<OwnerOversight {...props} data={{ ...data, ...snapshot }} mode="departments" />);
    const team = within(screen.getByRole("region", { name: "Front Desk rooms with open work" }));
    const level = within(team.getByRole("group", { name: "Floor 3" }));
    fireEvent.click(level.getByRole("button", { name: "Room 305 · Needs attention" }));
    const detail = () => within(screen.getByRole("dialog"));
    expect(detail().getByText("Garden Twin")).toBeTruthy();
    fireEvent.click(detail().getByRole("button", { name: /Air conditioning/ }));
    expect(detail().getByText("Maintenance · Read-only")).toBeTruthy();
    fireEvent.click(detail().getByRole("button", { name: "Back" }));
    expect(detail().getByText("Garden Twin")).toBeTruthy();
    fireEvent.click(detail().getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Watch" }));
    expect(screen.queryByRole("region", { name: "Front Desk rooms with open work" })).toBeNull();
    expect(screen.getByRole("button", { name: "Review stay" })).toBeTruthy();
  });

  it("reviews critical repairs in all three layouts with linked room information and no staff actions", () => {
    render(<OwnerOversight {...props} mode="operations" />);
    fireEvent.click(screen.getByRole("button", { name: /Critical repairs/ }));
    const dispatch = screen.getByRole("tab", { name: "Dispatch" });
    expect(dispatch.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("heading", { name: "Air conditioning" })).toBeTruthy();
    fireEvent.keyDown(dispatch, { key: "ArrowRight" });
    expect(screen.getByRole("heading", { name: "Floor 3" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Room 305/ }));
    const detail = within(screen.getByRole("dialog"));
    expect(detail.getByText(/Read-only/)).toBeTruthy();
    expect(detail.getByText(/H-201/)).toBeTruthy();
    expect(screen.getByRole("dialog").querySelector("[data-equipment]")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("tab", { name: "Route" }));
    fireEvent.click(screen.getByRole("button", { name: "Review issue" }));
    expect(screen.queryByRole("button", { name: /claim|start repair|raise priority|report issue/i })).toBeNull();
  });

  it("retains the selected repair across layouts and keeps the chosen view while searching", async () => {
    const snapshot = oversightSnapshot({ ...input, orders: [...input.orders,
      { ...input.orders[0], id: "other", issue: "Broken lamp", severity: "normal", room_id: null, room_number: "506" }] });
    render(<OwnerOversight {...props} data={{ ...data, ...snapshot }} mode="departments" start={{ department: "maintenance" }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Floors" }));
    expect(screen.getByRole("heading", { name: "No floor set" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Floor 5" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Route" }));
    fireEvent.click(screen.getByRole("button", { name: "Next stop" }));
    expect(screen.getByRole("heading", { name: "Broken lamp" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Dispatch" }));
    expect(screen.getByRole("heading", { name: "Broken lamp" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Floors" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "lamp" } });
    await screen.findByText("1 of 2 records");
    expect(screen.getByRole("tab", { name: "Floors" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByText("Air conditioning")).toBeNull();
  });

  it("drills into the affected room once and retains the selection after closing", () => {
    render(<OwnerOversight {...props} mode="operations" />);
    const blocked = screen.getByRole("button", { name: /Blocked rooms/ });
    fireEvent.click(blocked);
    fireEvent.click(screen.getByRole("button", { name: "Review room" }));
    const dialog = within(screen.getByRole("dialog"));
    for (const item of [/Air conditioning/, /Turnover/, /Arrival today/, /H-201/, /Unavailable for assignment/]) {
      expect(dialog.getByText(item)).toBeTruthy();
    }
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(blocked.getAttribute("aria-pressed")).toBe("true");
  });

  it("opens the selected department, searches beyond page one and preserves a failed refresh", async () => {
    const view = render(<OwnerOversight {...props} mode="departments" start={{ department: "housekeeping" }} />);
    expect(screen.getByRole("status").textContent).toContain("24 of 24");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "423" } });
    await screen.findByRole("heading", { name: "Room 423" });
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(props.refresh).toHaveBeenCalledOnce();
    view.rerender(<OwnerOversight {...props} mode="departments" error="Offline" />);
    expect(screen.getByRole("alert").textContent).toContain("last successful");
    expect(screen.getByRole("status").textContent).toContain("1 of 24");
    fireEvent.click(screen.getByRole("button", { name: /Supplies/ }));
    expect(screen.getByText("Bath towels")).toBeTruthy();
    expect(screen.getByText(/Reorder at 6 pcs/)).toBeTruthy();
  });

  it("uses verified floors, preserves the selected task in Focus and never offers owner task actions", () => {
    const snapshot = oversightSnapshot({ ...input, rooms: [{ ...input.rooms[0], floor: "Mezzanine" }] });
    render(<OwnerOversight {...props} data={{ ...data, ...snapshot }} mode="departments" start={{ department: "housekeeping" }} />);
    expect(screen.getByRole("button", { name: "Split" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: "Room 305" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Floors" }));
    expect(screen.getByText("Floor Mezzanine", { selector: "summary" })).toBeTruthy();
    expect(screen.getByText("No floor set", { selector: "summary" })).toBeTruthy();
    expect(screen.queryByText("Floor 3", { selector: "summary" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Room 305/ }));
    const detail = within(screen.getByRole("dialog"));
    for (const term of [/Air conditioning/, /H-201/, /Unavailable for assignment/, /Overdue since/]) {
      expect(detail.getByText(term)).toBeTruthy();
    }
    expect(detail.queryByRole("button", { name: /claim|start cleaning|pass inspection|reassign/i })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: /Room 423/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Focus" }));
    expect(screen.getByRole("heading", { name: "Room 423" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous task" }));
    expect(screen.getByRole("heading", { name: "Room 422" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    expect(screen.getByRole("heading", { name: "Room 422" })).toBeTruthy();
  });

  it("opens room care from Executive Operations while preserving mixed review queues", () => {
    render(<OwnerOversight {...props} mode="operations" />);
    fireEvent.click(screen.getByRole("button", { name: /Overdue room care/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review room" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/Read-only/)).toBeTruthy();
    expect(dialog.getByText(/Air conditioning/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.queryByRole("group", { name: "Housekeeping layout" })).toBeNull();
  });

  it("finds rooms by linked department and issue without counting the same room twice", async () => {
    render(<OwnerOversight {...props} mode="operations" />);
    fireEvent.click(screen.getByRole("button", { name: "Room impact" }));
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Department" }));
    fireEvent.click(screen.getByRole("option", { name: "Maintenance" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Air conditioning" } });
    await screen.findByText("1 of 1 record");
    expect(screen.getAllByRole("button", { name: "Review room" })).toHaveLength(1);
    expect(screen.getByText("Critical repair")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "missing" } });
    await screen.findByText("No matching records");
  });

  it("preserves the arrival context and distinguishes an empty filtered view", () => {
    render(<OwnerOversight {...props} mode="operations" start={{ scope: "arrivals" }} />);
    expect(screen.getByRole("button", { name: "Watch", pressed: true })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Arrival today" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Current occupancy/ }));
    expect(screen.getByText("No matching records")).toBeTruthy();
    expect(screen.getByText("No serviceable rooms")).toBeTruthy();
  });
});

it("switches low stock between Shelves and Logbook without enabling staff inventory actions", () => {
  render(<OwnerOversight {...props} mode="departments" start={{ department: "stock" }} />);
  expect(screen.getByRole("button", { name: "Shelves" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Logbook" }));
  fireEvent.click(within(screen.getByRole("table", { name: "Supply logbook" })).getByRole("button", { name: "Bath towels" }));
  expect(within(screen.getByRole("dialog")).getByText(/Read-only/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Record use|Correct count|Start a count/i })).toBeNull();
});

it("combines only matching request lines from one submission without exposing a batch ID", () => {
  const line = { id: "first", batch_id: "private-batch", approval_status: "pending", created_at: today + "T03:00:00Z",
    department: "housekeeping", priority: "normal", status: "open", escalation_status: null, reservation_id: null, due_at: null };
  const snapshot = oversightSnapshot({ ...input, requests: [line, { ...line, id: "second" }, { ...line, id: "third", batch_id: "separate" }] });
  expect(JSON.stringify(snapshot)).not.toContain("private-batch");
  render(<OwnerOversight {...props} data={{ ...data, ...snapshot }} mode="departments" start={{ department: "requests" }} />);
  expect(screen.getByText(/housekeeping request · 2 items/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /No room assigned/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Review issue" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Awaiting Front Desk review")).toBeTruthy();
  expect(dialog.queryByRole("button", { name: /Approve|Start|Complete|Escalate/ })).toBeNull();
});
