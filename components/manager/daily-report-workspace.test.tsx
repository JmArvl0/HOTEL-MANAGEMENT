// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReportEntry } from "@/lib/daily-report-history";
import FrontDeskReportsPanel from "./front-desk-reports-panel";

const today = "2026-04-20";
function entry(id: number, overrides: Partial<ReportEntry> = {}): ReportEntry {
  return {
    id: "record-" + id, report_date: "2026-04-" + String(19 - id).padStart(2, "0"),
    status: "submitted", version: 3, submitted_by_name: "Ana Ramos", submitted_at: "2026-04-19T01:12:00Z",
    reviewed_by_name: null, reviewed_at: null, review_note: null, supersedes: null, ...overrides,
  };
}
const snapshot = (reportDate: string) => ({
  reportDate, generatedAt: "2026-04-20T01:30:00Z", previewVersion: "a".repeat(32),
  reservations: { created: 5, bySource: { website: 5 }, arrivals: 3, departures: 2, cancelled: 0, noShow: 1 },
  guestRequests: { opened: 1, escalated: 0, openByDepartment: { housekeeping: 1 } },
  collections: { count: 2, total: 3400.25, byMethod: { cash: 3400.25 }, byPurpose: { stay_payment: 2 } },
  cashShifts: { closed: 1, counted: 3400, expected: 3400.25, variance: -0.25 },
  rooms: { occupied: 3 }, transportation: {}, approvals: {},
});

function setup(rows: ReportEntry[] = []) {
  const writes: unknown[] = [];
  const flags = { failed: false, stale: false, conflict: false };
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const query = new URL(path, "http://localhost").searchParams;
    if (init?.method === "POST") {
      writes.push(JSON.parse(String(init.body)));
      if (flags.conflict) return Response.json({ error: "Hotel activity changed since this preview. Generate it again before submitting." }, { status: 409 });
      return Response.json({ data: {} });
    }
    if (query.has("date")) return Response.json({ data: snapshot(query.get("date")!) });
    if (query.has("record")) {
      const item = rows.find(row => row.id === query.get("record"))!;
      return Response.json({ data: { id: item.id, version: item.version + Number(flags.stale), snapshot: snapshot(item.report_date) } });
    }
    if (flags.failed) return Response.json({ error: "Unable to load reports." }, { status: 503 });
    return Response.json({ data: { rows } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, writes, flags };
}
const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
const confirm = async (name: string) => fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
const show = (role: "front_desk" | "manager" | "owner" = "front_desk", initialDate = role === "front_desk" ? today : undefined) =>
  render(<FrontDeskReportsPanel role={role} initialDate={initialDate} />);

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Daily operations report", () => {
  it("filters the entire history and retains the selected page when closing details", async () => {
    const rows = Array.from({ length: 13 }, (_, i) => entry(i, i >= 10 ? { status: "returned", submitted_by_name: "Ben Tan" } : {}));
    const { fetch } = setup(rows);
    show();
    await click("History");
    expect((await screen.findByRole("button", { name: /^Total reports/ })).textContent).toContain("13");
    expect(screen.getByRole("button", { name: /^Needs revision/ }).textContent).toContain("3");
    await click("Next page of reports");
    await click("View report Apr 9, 2026");
    await screen.findByText("₱3,400.00");
    await click("History");
    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    await click(/^Needs revision/);
    expect(screen.getAllByRole("button", { name: /^View report/ })).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("Report date from"), { target: { value: "2026-04-09" } });
    expect(screen.getAllByRole("button", { name: /^View report/ })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Search by submitting staff"), { target: { value: "ana" } });
    await screen.findByText("No matching reports");
    await click("Clear filters");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("charts only actual submissions and the selected preview, with no extra per-day queries", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(today + "T06:00:00Z"));
    const { fetch } = setup([entry(0, { trend: { arrivals: 0, departures: 6, collections: 5200.15 } }), entry(1)]);
    show();
    await screen.findByRole("article", { name: "Report preview" });
    const bars = within(screen.getByRole("group", { name: "collections by day" }));
    expect(bars.getAllByRole("button")).toHaveLength(14);
    const selected = bars.getByRole("button", { name: /Apr 20, 2026 · ₱3,400.25/ });
    expect(selected.getAttribute("aria-pressed")).toBe("true");
    expect(bars.getByRole("button", { name: /Apr 19, 2026 · ₱5,200.15/ })).toBeTruthy();
    expect(bars.getByRole("button", { name: /Apr 18, 2026 · Unavailable/ })).toBeTruthy();
    await click("Arrivals");
    fireEvent.keyDown(selected, { key: "ArrowLeft" });
    const previous = bars.getByRole("button", { name: /Apr 19, 2026 · 0/ });
    expect(document.activeElement).toBe(previous);
    expect(fetch).toHaveBeenCalledTimes(2);
    fireEvent.click(previous);
    await screen.findByRole("article", { name: "Saved report" });
    expect(fetch).toHaveBeenLastCalledWith("/api/front-desk/reports?record=record-0", expect.anything());
    expect(screen.queryByRole("button", { name: "Submit to Manager" })).toBeNull();
    await click("Departures");
    expect(bars.getByRole("button", { name: /Apr 19, 2026 · 2/ })).toBeTruthy();
  });

  it("never calls the preview endpoint for an unsubmitted Owner day", async () => {
    const { fetch } = setup([entry(0)]);
    show("owner", "2026-04-18");
    await screen.findByText("No Front Desk report submitted.");
    expect(fetch).toHaveBeenCalledTimes(1);
    await click("View latest");
    await screen.findByRole("article", { name: "Saved report" });
    expect(fetch.mock.calls.some(([path]) => path.includes("?date="))).toBe(false);
  });

  it("opens the Manager digest for the chosen day and waits for explicit generation", async () => {
    const { writes, fetch } = setup([entry(0)]);
    show("manager", "2026-04-19");
    await screen.findByRole("article", { name: "Saved report" });
    await click("AI digest");
    expect(writes).toHaveLength(0);
    fetch.mockImplementationOnce(async () => Response.json({ data: {
      executiveOverview: "Check incoming groups.", bottlenecks: [], actionPlan: [],
    } }));
    await confirm("Generate digest");
    await screen.findByText("Check incoming groups.");
    expect(fetch).toHaveBeenLastCalledWith("/api/ai/report-summary",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ date: "2026-04-19", mode: "digest" }) }));
  });

  it("shows centavos and discards the preview when its date changes", async () => {
    setup();
    show();
    await screen.findByText("-₱0.25");
    expect(screen.getByText("Shortage")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit to Manager" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2026-04-17" } });
    expect(screen.queryByRole("button", { name: "Submit to Manager" })).toBeNull();
    expect(screen.queryByText("-₱0.25")).toBeNull();
  });

  it("ignores a late response after the report date changes", async () => {
    const { fetch } = setup();
    show();
    const button = await screen.findByRole("button", { name: "Refresh preview" });
    let finish!: (response: Response) => void;
    fetch.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
    fireEvent.click(button);
    const signal = fetch.mock.calls[2][1]?.signal;
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2026-04-17" } });
    expect(signal?.aborted).toBe(true);
    await screen.findByRole("heading", { name: "Apr 17, 2026" });
    finish(Response.json({ data: snapshot(today) }));
    await click("Submit to Manager");
    expect((await screen.findByRole("dialog")).textContent).toContain("Apr 17, 2026");
  });

  it("submits the preview version only and requires regeneration after a stale response", async () => {
    const { writes, flags } = setup();
    flags.conflict = true;
    show();
    await click("Submit to Manager");
    await confirm("Submit to Manager");
    await screen.findByText(/activity changed/i);
    await screen.findByRole("button", { name: "Generate preview" });
    expect(writes).toEqual([{ reportDate: today, previewVersion: "a".repeat(32) }]);
    expect(screen.queryByRole("button", { name: "Submit to Manager" })).toBeNull();
  });

  it("shows the correction and links the returned version on resubmission", async () => {
    const row = entry(0, { status: "returned", review_note: "Check the evening drawer" });
    const { writes } = setup([row]);
    show("front_desk", row.report_date);
    await screen.findByText("Check the evening drawer");
    await click("Prepare revision");
    await click("Resubmit to Manager");
    await confirm("Resubmit to Manager");
    await screen.findByText("Revised report submitted to the Manager.");
    expect(writes).toEqual([{ reportDate: row.report_date, previewVersion: "a".repeat(32), supersedes: row.id }]);
  });

  it("keeps superseded returns in the timeline and out of actionable totals", async () => {
    const older = entry(1, { status: "returned", review_note: "Check the shift" });
    setup([entry(0, { report_date: older.report_date, supersedes: older.id }), older]);
    show("front_desk", older.report_date);
    await click(/^Review history/);
    await screen.findByText("Resubmitted");
    expect(screen.getByText("Check the shift")).toBeTruthy();
    await click("View version 1");
    await screen.findByText("Replaced");
    expect(screen.getByText("Check the shift")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Prepare revision" })).toBeNull();
    await click("History");
    expect(screen.getByRole("button", { name: /^Needs revision/ }).textContent).toContain("0");
    await click(/^Replaced/);
    expect(screen.getAllByRole("button", { name: /^View report/ })).toHaveLength(1);
  });

  it.each(["return", "acknowledge"])("keeps the Manager's %s decision versioned", async decision => {
    const { writes } = setup([entry(0)]);
    show("manager");
    await click(decision === "return" ? "Return for revision" : "Acknowledge");
    const modal = within(await screen.findByRole("dialog"));
    if (decision === "return") {
      expect((modal.getByRole("button", { name: "Return report" }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.change(modal.getByRole("textbox"), { target: { value: "Review the count." } });
    }
    await confirm(decision === "return" ? "Return report" : "Acknowledge");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes).toEqual([{ decision, note: decision === "return" ? "Review the count." : "", version: 3 }]);
  });

  it("returns a report with the lines the Manager marked", async () => {
    const { writes } = setup([entry(0)]);
    show("manager");
    await click("Return for revision");
    const modal = within(await screen.findByRole("dialog"));
    fireEvent.click(modal.getAllByRole("checkbox")[0]);
    fireEvent.change(modal.getByRole("textbox"), { target: { value: "x".repeat(1000) } });
    expect(modal.getByRole("alert").textContent).toContain("Shorten the message");
    expect((modal.getByRole("button", { name: "Return report" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(modal.getByRole("textbox"), { target: { value: "" } });
    await confirm("Return report");
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ decision: "return", note: expect.stringMatching(/^Check: .+\.$/) });
  });

  it("keeps the Owner read-only and lets them browse saved reports", async () => {
    setup([entry(0), entry(1)]);
    show("owner");
    await screen.findByRole("article", { name: "Saved report" });
    await click("Next report");
    await screen.findByRole("heading", { name: "Apr 18, 2026" });
    expect(screen.queryByRole("button", { name: /Acknowledge$|Return for revision|Generate preview|Submit to Manager/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /AI digest/ })).toBeNull();
  });

  it("does not show zero totals on a failed read or offer stale review actions", async () => {
    const { flags } = setup([entry(0)]);
    flags.failed = true;
    show("manager");
    await screen.findByRole("alert");
    expect(screen.queryByText("No reports submitted yet")).toBeNull();
    expect(screen.queryByText("Total reports")).toBeNull();
    flags.failed = false;
    flags.stale = true;
    await click("Retry history");
    await screen.findByText(/This report changed/);
    expect(screen.queryByRole("button", { name: "Acknowledge" })).toBeNull();
  });
});
