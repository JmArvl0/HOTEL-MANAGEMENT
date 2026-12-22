// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OwnerDashboardClient from "./owner-dashboard-client";

vi.mock("@/components/manager/hotel-command-center", () => ({
  default: ({ onNavigate }: { onNavigate: (key: string, detail?: string) => void }) => <>
    <div>Owner overview</div>
    <button onClick={() => onNavigate("rooms", "ready")}>Ready queue</button>
    <button onClick={() => onNavigate("maintenance", "critical")}>Repair queue</button>
    <button onClick={() => onNavigate("stock")}>Supply queue</button>
    <button onClick={() => onNavigate("arrivals")}>Arrival queue</button>
    <button onClick={() => onNavigate("departures")}>Departure queue</button>
    <button onClick={() => onNavigate("approvals")}>Review exceptions</button>
  </>,
}));
vi.mock("@/components/owner/business-performance", () => ({ default: () => null }));
vi.mock("@/components/front-desk/past-checkout-panel", () => ({ PastCheckoutPanel: () => null }));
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
  it("opens Owner decisions and retains the last snapshot on a failed refresh", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { items: [], at: 123, timeZone: "Asia/Manila" } }))
      .mockResolvedValueOnce(Response.json({ error: "Unable to update." }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ error: "Sign in again." }, { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    render(<OwnerDashboardClient user={{ id: "owner-1", name: "Owner", role: "owner" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Review exceptions" }));
    await screen.findByRole("heading", { name: "Haven Decisions" });
    expect(fetch).toHaveBeenCalledWith("/api/owner/data?section=exceptions", { cache: "no-store" });
    fireEvent.click(screen.getByRole("button", { name: "Refresh decisions" }));
    await screen.findByText(/Refresh failed/);
    expect(screen.getByText("No exceptions awaiting your decision")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Refresh decisions" }));
    await screen.findByText("Executive data unavailable");
    expect(screen.queryByText("Haven Decisions")).toBeNull();
  });
  it.each([
    ["Ready queue", "operations", "Ready rooms"],
    ["Repair queue", "operations", "Critical repairs"],
    ["Supply queue", "departments", "Supplies"],
    ["Arrival queue", "operations", "Arrivals left"],
    ["Departure queue", "operations", "Departures left"],
  ])("opens the requested view from %s", async (action, section, heading) => {
    const fetch = vi.fn(async () => Response.json({ data: { metrics: {}, items: [] } }));
    vi.stubGlobal("fetch", fetch);
    render(<OwnerDashboardClient user={{ id: "owner-1", name: "Owner", role: "owner" }} />);
    fireEvent.click(screen.getByRole("button", { name: action }));
    await screen.findByRole("heading", { name: heading });
    expect(fetch).toHaveBeenCalledWith("/api/owner/data?section=" + section, { cache: "no-store" });
  });

  it("waits for Executive Operations data before rendering its metrics", async () => {
    let finishRequest!: (response: Response) => void;
    const request = new Promise<Response>((resolve) => { finishRequest = resolve; });
    const fetch = vi.fn(() => request);
    vi.stubGlobal("fetch", fetch);
    render(<OwnerDashboardClient user={{ id: "owner-1", name: "Owner", role: "owner" }} />);

    await waitFor(() => expect(screen.getByText("Owner overview")).toBeTruthy());
    const executive = screen.getByRole("button", { name: "Executive" });
    if (executive.getAttribute("aria-expanded") === "false") fireEvent.click(executive);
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
    const executive = screen.getByRole("button", { name: "Executive" });
    if (executive.getAttribute("aria-expanded") === "false") fireEvent.click(executive);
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
    const executive = screen.getByRole("button", { name: "Executive" });
    if (executive.getAttribute("aria-expanded") === "false") fireEvent.click(executive);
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
