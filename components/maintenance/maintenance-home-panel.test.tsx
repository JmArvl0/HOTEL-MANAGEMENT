// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import MaintenanceHomePanel, { MaintenanceHomeView } from "./maintenance-home-panel";
import { buildMaintenanceHome, type MaintenanceSource } from "@/lib/maintenance-home";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const order = (id: string, over: Partial<MaintenanceSource["orders"][number]> = {}): MaintenanceSource["orders"][number] => ({
  id, room_id: null, room_number: "101", target_label: null, issue: `Leaking tap ${id}`, category: "Plumbing", priority: "normal",
  status: "open", serviceability_impact: "serviceable", assigned_user_id: null, created_at: "2026-12-10T02:00:00Z", ...over,
});
const home = (over: Partial<MaintenanceSource> = {}) => buildMaintenanceHome({ orders: [], arrivals: [], occupiedRooms: [], assets: [], ...over }, { today: "2026-12-15", actorId: "me" });
const actions = () => ({ onOpenOrder: vi.fn(), onOpenOrders: vi.fn() });

describe("Maintenance home", () => {
  it("shows one all-clear line and no empty sections when nothing needs work", () => {
    render(<MaintenanceHomeView data={home()} actions={actions()} />);
    expect(screen.getByRole("status").textContent).toContain("All clear");
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });

  it("flags a guest arriving today in words and opens the work order", () => {
    const act = actions();
    render(<MaintenanceHomeView data={home({ orders: [order("MWO-1", { room_id: "r1", priority: "urgent" })], arrivals: [{ room_id: "r1", room_number: "101" }] })} actions={act} />);
    expect(screen.getByText("Guest arrives today")).toBeTruthy();
    expect(screen.getByText("urgent")).toBeTruthy();
    expect(screen.getByText("Oldest open").parentElement?.parentElement?.textContent).toContain("5 days");
    fireEvent.click(screen.getByRole("button", { name: /Open work order MWO-1, room 101/ }));
    expect(act.onOpenOrder).toHaveBeenCalledWith("MWO-1");
    fireEvent.click(screen.getByRole("button", { name: /All work orders/ }));
    expect(act.onOpenOrders).toHaveBeenCalled();
    expect(screen.queryByText("Preventive service due")).toBeNull();
    expect(screen.queryByText("Repeat problems")).toBeNull();
  });

  it("shows five orders, then all on request", () => {
    render(<MaintenanceHomeView data={home({ orders: Array.from({ length: 7 }, (_, index) => order(`MWO-${index}`)) })} actions={actions()} />);
    expect(screen.getAllByRole("button", { name: /Open work order/ })).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(screen.getAllByRole("button", { name: /Open work order/ })).toHaveLength(7);
  });

  it("shows preventive service and repeat problems when there are some", () => {
    render(<MaintenanceHomeView data={home({
      orders: [order("A"), order("B", { status: "completed" })],
      assets: [{ id: "x", name: "Aircon 101", room_number: "101", location: null, next_service_date: "2026-12-13" }],
    })} actions={actions()} />);
    expect(screen.getByText("Preventive service due")).toBeTruthy();
    expect(screen.getByText("2 days overdue")).toBeTruthy();
    expect(screen.getByText("Repeat problems")).toBeTruthy();
    expect(screen.getByText("2×")).toBeTruthy();
  });

  it("loads from the maintenance route and retries after an error", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: "The maintenance overview is temporarily unavailable." }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: home() }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<MaintenanceHomePanel actions={actions()} />);
    expect(screen.getByLabelText("Loading the maintenance overview")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("temporarily unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText(/All clear/)).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith("/api/maintenance/home", { cache: "no-store" });
  });
});
