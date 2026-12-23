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
    await screen.findByText(/Room 423/);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(props.refresh).toHaveBeenCalledOnce();
    view.rerender(<OwnerOversight {...props} mode="departments" error="Offline" />);
    expect(screen.getByRole("alert").textContent).toContain("last successful");
    expect(screen.getByRole("status").textContent).toContain("1 of 24");
    fireEvent.click(screen.getByRole("button", { name: /Supplies/ }));
    expect(screen.getByText("Bath towels")).toBeTruthy();
    expect(screen.getByText(/Reorder at 6 pcs/)).toBeTruthy();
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
    expect(screen.getByText(/Arrival today/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Current occupancy/ }));
    expect(screen.getByText("No matching records")).toBeTruthy();
    expect(screen.getByText("No serviceable rooms")).toBeTruthy();
  });
});
