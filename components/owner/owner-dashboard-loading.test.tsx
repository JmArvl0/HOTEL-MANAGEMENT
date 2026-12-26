// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OwnerDashboardClient from "./owner-dashboard-client";

vi.mock("@/components/manager/hotel-command-center", () => ({ default: () => <div>Owner overview</div> }));
vi.mock("@/components/manager/hotel-operations-panel", () => ({ default: () => <div>Hotel operations</div>, OperatingDateBanner: () => null }));
vi.mock("@/components/ai/ai-drawer-entry", () => ({ default: () => null }));
vi.mock("@/components/auth/session-expiry-guard", () => ({ SessionExpiryGuard: () => null }));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/components/ui/ProfilePopover", () => ({ ProfilePopover: () => null }));
vi.mock("@/components/ui/toast-stack", () => ({ ToastStack: () => null, useToasts: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/action-dialogs", () => ({ useActionDialogs: () => ({ view: null, askForm: vi.fn() }) }));
vi.mock("@/components/ui/sound-toggle", () => ({ useNotificationSound: () => [false, vi.fn()] }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Owner dashboard section loading", () => {
  it.each([
    ["Recent transactions", "transactions", "Payment"],
    ["Refund attention", "refunds", "Refund"],
    ["Cash shift history", "cash shifts", "Cashier"],
  ])("opens the complete %s ledger and returns to its preview", async (title, noun, prefix) => {
    const rows = (name: string) => Array.from({ length: 11 }, (_, index) => ({
      id: `${name}-${index + 1}`,
      reservation_id: `${name} ${index + 1}`,
      staff_name: `${name} ${index + 1}`,
      status: "pending",
    }));
    const fetch = vi.fn(async () => Response.json({ data: {
      metrics: { netCollections: 850 },
      transactions: rows("Payment"), refunds: rows("Refund"), cashShifts: rows("Cashier"),
    } }));
    vi.stubGlobal("fetch", fetch);
    render(<OwnerDashboardClient user={{ id: "owner-1", name: "Owner", role: "owner" }} />);

    fireEvent.click(screen.getByRole("button", { name: "Financial Overview" }));
    const seeAll = await screen.findByRole("button", { name: `See all ${title.toLowerCase()}` });
    expect(screen.queryByText(`${prefix} 4`, { exact: false })).toBeNull();

    fireEvent.click(seeAll);
    const back = screen.getByRole("button", { name: "Back to Financial Overview" });
    expect(document.activeElement).toBe(back);
    expect(screen.queryByText("Net collections")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Modules" })).toBeTruthy();
    expect(screen.getByText(`${prefix} 4`, { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `Next page of ${noun}` }));
    expect(screen.getByText(`${prefix} 11`, { exact: false })).toBeTruthy();

    fireEvent.click(back);
    expect(screen.getByText("Net collections")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: `See all ${title.toLowerCase()}` }));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("waits for Executive Operations data before rendering its metrics", async () => {
    let finishRequest!: (response: Response) => void;
    const request = new Promise<Response>((resolve) => { finishRequest = resolve; });
    const fetch = vi.fn(() => request);
    vi.stubGlobal("fetch", fetch);
    render(<OwnerDashboardClient user={{ id: "owner-1", name: "Owner", role: "owner" }} />);

    await waitFor(() => expect(screen.getByText("Owner overview")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Executive Operations" }));
    expect(screen.getByText("Loading executive records…")).toBeTruthy();
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/owner/data?section=operations", { cache: "no-store" }));

    await act(async () => finishRequest(Response.json({ data: { metrics: { occupancy: 37, blockedRooms: 2, overdueHousekeeping: 0, criticalMaintenance: 0 }, departmentSummary: {}, risks: {}, trend: [] } })));
    expect(screen.getByText("37%")).toBeTruthy();
  });

  it("shows a retryable error instead of rendering missing operations data", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "Unable to load executive governance data." }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ data: { metrics: { occupancy: 42 }, departmentSummary: {}, risks: {}, trend: [] } }));
    vi.stubGlobal("fetch", fetch);
    render(<OwnerDashboardClient user={{ id: "owner-1", name: "Owner", role: "owner" }} />);

    await waitFor(() => expect(screen.getByText("Owner overview")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Executive Operations" }));
    await waitFor(() => expect(screen.getByText("Executive data unavailable")).toBeTruthy());
    expect(screen.queryByText("0%")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("42%")).toBeTruthy());
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps an older response from replacing the current section", async () => {
    let finishOperations!: (response: Response) => void;
    let finishDepartments!: (response: Response) => void;
    const operations = new Promise<Response>((resolve) => { finishOperations = resolve; });
    const departments = new Promise<Response>((resolve) => { finishDepartments = resolve; });
    const fetch = vi.fn((url: string) => url.includes("operations") ? operations : departments);
    vi.stubGlobal("fetch", fetch);
    render(<OwnerDashboardClient user={{ id: "owner-1", name: "Owner", role: "owner" }} />);

    await waitFor(() => expect(screen.getByText("Owner overview")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Executive Operations" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Departments" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));

    await act(async () => finishDepartments(Response.json({ data: { departmentSummary: {}, risks: {} } })));
    expect(screen.getByText("Department oversight")).toBeTruthy();
    await act(async () => finishOperations(Response.json({ data: { metrics: { occupancy: 77 }, departmentSummary: {}, risks: {}, trend: [] } })));
    expect(screen.getByText("Department oversight")).toBeTruthy();
    expect(screen.queryByText("77%")).toBeNull();
  });
});
