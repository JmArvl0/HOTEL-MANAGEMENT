// @vitest-environment jsdom
// Staff & Duty: counts match the board, unassigned work is visible, failures never read as "no staff".
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { shiftWindow, teamSnapshot } from "./staff-duty-model";
import type { WorkforceMember, WorkforceSnapshot } from "@/lib/workforce";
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
const show = async (onOpenWork = vi.fn()) => {
  render(<StaffDutyPanel onOpenWork={onOpenWork} />);
  await screen.findByRole("region", { name: "Team Board" });
  return onOpenWork;
};
const lanes = () => within(screen.getByRole("region", { name: "Team Board" }));
const dialog = () => within(screen.getByRole("dialog"));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const clickInDialog = (name: string | RegExp) => fireEvent.click(dialog().getByRole("button", { name }));
const coverage = () => within(screen.getByRole("region", {name:"Coverage"}));
const snapshot = (overrides: Partial<WorkforceMember> = {}): WorkforceSnapshot => {
  const now = Date.now();
  const stamp = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  const ana: WorkforceMember = {
    userId: "ana", name: "Ana Cruz", role: "housekeeping", employeeId: "HK-75", linkId: "L75",
    status: "on_duty", observedAt: stamp(0), receivedAt: stamp(0), validUntil: stamp(10),
    shiftStartsAt: stamp(-450), shiftEndsAt: stamp(30), openTasks: 3, ...overrides,
  };
  return {
    receiverConfigured: true, canManage: false, generatedAt: stamp(0), scope: "team",
    settings: { sourceSystem: "sample", propertyId: "test", autoAssignCheckout: false, version: 1 },
    unassignedCheckoutTasks: 2, staff: [
      ana, { ...ana, name: "Lito Galang", userId: "lito", employeeId: "HK-89", linkId: "L89", status: "on_break", openTasks: 0 },
    ],
  };
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Staff & Duty", () => {
  it("starts on Team Board and each workload count filters to exactly that work", async () => {
    serve(); await show();
    expect(screen.getByRole("button", {name:"Team Board"}).getAttribute("aria-pressed")).toBe("true");
    const totals=within(screen.getByRole("group",{name:"Work status"}));
    expect(totals.getByRole("button", {name:/All open work/}).textContent).toContain("1 done today");
    expect(lanes().getByRole("region",{name:"Housekeeping"}).querySelectorAll("[data-job]")).toHaveLength(5);
    for (const [name, kind, total] of [["In progress", "now", 2], ["Waiting", "wait", 3], ["Unassigned", "open", 2]] as const) {
      const key = totals.getByRole("button", { name: new RegExp(name) });
      expect(key.querySelector("strong")?.textContent).toBe(String(total));
      fireEvent.click(key);
      expect(document.querySelectorAll("[data-job]")).toHaveLength(total);
      expect(document.querySelectorAll(`[data-job=${kind}]`)).toHaveLength(total);
      fireEvent.click(key);
    }
  });

  it("leads with urgent unassigned work, suggests the least loaded teammate and opens the exact room", async () => {
    serve(); const open = await show();
    press("Needs attention");
    expect(dialog().getAllByRole("button",{name:/Room/}).map(row=>row.querySelector("strong")?.textContent))
      .toEqual(["Room 305Urgent","Room 212","Room 407Urgent"]);
    expect(dialog().getByText("Uneven workload · Housekeeping")).toBeTruthy();
    clickInDialog(/Room 305/);
    expect(dialog().getAllByRole("button",{name:/Ana|Lito/}).map(row=>row.querySelector("strong")?.textContent))
      .toEqual(["Lito Galang","Ana Cruz"]);
    expect(dialog().getByText(/Confirm unverified shifts/)).toBeTruthy();
    clickInDialog("Assign in Housekeeping");
    expect(open).toHaveBeenCalledWith("housekeeping_tasks","305");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a maintenance order by its own id and preserves the cash queue", async () => {
    serve(); const open = await show();
    fireEvent.click(lanes().getByRole("button", { name: /Room 407/ }));
    clickInDialog("Open in Maintenance");
    expect(open).toHaveBeenCalledWith("maintenance_orders", "MWO-1");
    fireEvent.click(lanes().getByRole("button", { name: /Mia Reyes/ }));
    clickInDialog("Open Cash & Shifts");
    expect(open).toHaveBeenCalledWith("cash_shifts",undefined);
  });

  it("does not suggest someone whose received shift says they are away", async () => {
    serve(board(),snapshot()); await show();
    await screen.findByText("On duty");
    fireEvent.click(lanes().getByRole("button",{name:/Room 305/}));
    expect(dialog().queryByText("Lito Galang")).toBeNull();
    expect(dialog().getByText("Ana Cruz")).toBeTruthy();
  });

  it("shows a person's work and distinguishes idle staff from off-duty staff", async () => {
    serve(); await show();
    fireEvent.click(lanes().getByRole("button", { name: /Ana Cruz/ }));
    expect(dialog().getAllByRole("button", {name:/Room/})).toHaveLength(3);
    clickInDialog("Close dialog");
    fireEvent.click(lanes().getByRole("button", { name: /Lito Galang/ }));
    expect(dialog().getByText(/No active work recorded/)).toBeTruthy();
    expect(dialog().getByText("Shift unverified")).toBeTruthy();
    clickInDialog("Close dialog");
    press(/How .*counted/);
    expect(dialog().getByText(STAFF_DUTY_BASIS_NOTE)).toBeTruthy();
  });

  it("searches by room and preserves the filter across views without additional requests", async () => {
    const fetcher=serve(board(),snapshot()); await show();
    const box = screen.getByRole("searchbox", { name: "Find a name, room or task" });
    fireEvent.change(box, { target: { value: "302" } });
    await waitFor(() => expect(document.querySelectorAll("[data-job]")).toHaveLength(1));
    press("Coverage");
    expect(coverage().getByRole("button", {name:/Ana Cruz.*–.*On duty/})).toBeTruthy();
    expect(coverage().queryByText("Lito Galang")).toBeNull();
    press("Team Board");
    expect(document.querySelectorAll("[data-job]")).toHaveLength(1);
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(await screen.findByText("Nothing matches")).toBeTruthy();
    press("Clear filters");
    await waitFor(() => expect(document.querySelectorAll("[data-job]")).toHaveLength(7));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("shows verified coverage, upcoming shift ends and opens evidence and profile from the chart", async () => {
    serve(board(),snapshot()); await show();
    await screen.findByText("On duty");
    press("Coverage");
    expect(coverage().getByText("1 on duty")).toBeTruthy();
    expect(coverage().getByText("Work near shift end")).toBeTruthy();
    expect(coverage().getByText("On break")).toBeTruthy();
    press("Ending within 1 hr");
    expect(coverage().queryByText("On break")).toBeNull();
    fireEvent.click(coverage().getByRole("button", {name:/Ana Cruz.*–.*On duty/}));
    expect(dialog().getByText("HK-75")).toBeTruthy();
    clickInDialog("Open profile");
    expect(dialog().getByText("Done today")).toBeTruthy();
    clickInDialog("Back");
    expect(dialog().getByText("HK-75")).toBeTruthy();
  });

  it("keeps Workforce data read-only, supports searching evidence and returning from details", async () => {
    const fetcher=serve(board(),snapshot()); await show();
    press("Shift updates");
    expect(await screen.findByText("Workforce connected")).toBeTruthy();
    fireEvent.change(dialog().getByRole("searchbox"), {target:{value:"HK-89"}});
    await waitFor(()=>expect(dialog().queryByText("Ana Cruz")).toBeNull());
    clickInDialog(/Lito Galang/);
    expect(dialog().getByText("HK-89")).toBeTruthy();
    clickInDialog("Back");
    expect(dialog().queryByText("Ana Cruz")).toBeNull();
    expect(dialog().getByText("Lito Galang")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("says what is clear when nothing waits", async () => {
    serve(board([])); await show();
    press("Needs attention");
    expect(dialog().getByText(/No unassigned work/)).toBeTruthy();
  });

  it("shows no numbers after a failed first check and lets a manager retry", async () => {
    serve(null);
    render(<StaffDutyPanel onOpenWork={vi.fn()} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Team Board")).toBeNull();
    serve(); press("Try again");
    expect(await screen.findByRole("region",{name:"Team Board"})).toBeTruthy();
  });

  it("keeps the last board but drops attendance evidence after a failed refresh", async () => {
    serve(board(),snapshot()); await show();
    await screen.findByText("On duty");
    serve(null); press("Refresh");
    expect(await screen.findByText(/Could not refresh/)).toBeTruthy();
    expect(document.querySelectorAll("[data-job]")).toHaveLength(7);
    press("Coverage");
    await waitFor(()=>expect(screen.queryByText("1 on duty")).toBeNull());
    expect(coverage().getAllByText("Unverified").length).toBeGreaterThan(0);
  });
});

describe("Coverage time boundaries", () => {
  it("uses verified windows only and recalculates actual shift and update expiry", () => {
    const current = snapshot();
    const now = Date.parse(current.generatedAt);
    const at = (source: WorkforceSnapshot, time = now) => teamSnapshot(board(), source, time).shift("ana");
    expect(at(current)).toMatchObject({status:"on_duty",ending:true});
    expect(at(current,now + 600_000)).toMatchObject({status:"stale",ending:false});
    expect(at(snapshot({shiftEndsAt:new Date(now).toISOString()}))).toMatchObject({status:"outside_shift",ending:false});
    expect(at(snapshot({shiftStartsAt:new Date(now + 20_000).toISOString()}))).toMatchObject({status:"outside_shift",ending:false});
    expect(at(snapshot({shiftStartsAt:null,shiftEndsAt:null}))).toMatchObject({status:"outside_shift",ending:false});
    expect(at(snapshot({validUntil:null}))).toMatchObject({status:"stale",ending:false});
    expect(at({...current,receiverConfigured:false})).toMatchObject({label:"Shift unverified",ending:false});
  });

  it("plots Manila time across midnight, clips outlying shifts and omits missing windows", () => {
    const now = Date.parse("2026-12-28T00:30:00+08:00");
    const chart = shiftWindow(now);
    const base = { label: "Test shift", ending: false };
    expect(chart.ticks).toEqual(["4 PM", "8 PM", "12 AM", "4 AM", "8 AM"]);
    expect(chart.marker).toBe(53.125);
    expect(chart.bar({...base,start:now - 12 * 3_600_000,end:now})).toEqual({ left:"0%", width:"53.125%" });
    expect(chart.bar({...base,start:now,end:now + 12 * 3_600_000})).toEqual({ left:"53.125%", width:"46.875%" });
    expect(chart.bar(base)).toBeUndefined();
  });
});
