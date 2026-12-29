// @vitest-environment jsdom
// The report's Download menu opens the browser print workflow for the preview.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import FrontDeskReportsPanel, { ReportSnapshotView } from "./front-desk-reports-panel";
import type { DailyReportSnapshot } from "@/lib/front-desk-reports";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const snapshot: DailyReportSnapshot = {
  reportDate: "2026-10-02",
  generatedAt: "2026-10-02T12:00:00Z",
  reservations: { created: 2, bySource: { Website: 2 }, arrivals: 1, departures: 0, cancelled: 0, noShow: 0 },
  guestRequests: { opened: 1, escalated: 0, openByDepartment: { housekeeping: 1 } },
  collections: { count: 1, total: 2670, byPurpose: { reservation_deposit: 2670 }, byMethod: { manual_gcash: 2670 } },
  rooms: { available: 40 },
  transportation: {},
  approvals: {},
};

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("?date=")) return { ok: true, json: async () => ({ data: snapshot }) };
      return { ok: true, json: async () => ({ data: { rows: [], page: 0, pageCount: 1, total: 0 } }) };
    }),
  );
}

describe("FrontDeskReportsPanel export", () => {
  it("shows room care only for reports with recorded housekeeping figures", () => {
    const { rerender } = render(<ReportSnapshotView snapshot={snapshot} />);
    expect(screen.queryByRole("button", { name: /Room care/ })).toBeNull();
    rerender(<ReportSnapshotView snapshot={{ ...snapshot, housekeeping: {
      tasksCompleted: 6, byType: { turnover: 5, refresh: 1 }, awaitingInspection: 2, avgTurnaroundMinutes: 43,
    } }} />);
    const care = screen.getByRole("button", { name: /Room care.*6 completed/ });
    fireEvent.click(care);
    expect(care.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Avg turnaround (min)").nextElementSibling?.textContent).toBe("43");
    expect(screen.getByText("Awaiting inspection").nextElementSibling?.textContent).toBe("2");
  });

  it("keeps the loading indicator visible until history arrives", async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => { finish = resolve; }));
    render(<FrontDeskReportsPanel role="front_desk" />);
    expect(screen.getByRole("status", { name: "Loading panel" })).toBeTruthy();
    finish(Response.json({ data: { rows: [], page: 0, pageCount: 1, total: 0 } }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading panel" })).toBeNull());
  });

  it("builds a preview and prints it from the Download menu", async () => {
    mockFetch();
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    render(<FrontDeskReportsPanel role="front_desk" initialDate={snapshot.reportDate} />);
    await screen.findByRole("article", { name: "Report preview" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Download daily operations report" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Download daily operations report" }));
    expect(print).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("option", { name: "Print / Save as PDF" }));
    expect(print).toHaveBeenCalledOnce();
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("report print CSS", () => {
  const css = readFileSync(join(process.cwd(), "app/staff-theme.css"), "utf8");

  it("lets the tall report preview break across printed pages", () => {
    // Regression: globals.css forces break-inside:avoid on every panel, so a
    // day-long preview could stall the browser's print preview entirely.
    expect(css).toMatch(/\.app-shell \.report-preview\{[^}]*break-inside:\s*auto/);
  });

  it("keeps interactive chrome off the printed page", () => {
    expect(css).toMatch(/\.app-shell \.report-actions[^{]*\{[^}]*display:\s*none/);
  });
});
