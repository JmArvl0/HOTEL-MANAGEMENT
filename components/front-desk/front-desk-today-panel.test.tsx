// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import FrontDeskTodayPanel, { FrontDeskTodayView } from "./front-desk-today-panel";
import type { FrontDeskToday, TodayArrival } from "@/lib/front-desk-today";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const arrival = (over: Partial<TodayArrival>): TodayArrival => ({
  id: "RSV-1", reference: "HVN-1", guestName: "Ana Cruz", roomType: "Deluxe King", roomNumber: null, hasRoom: false,
  expectedArrival: "14:00", minutesLate: 0, balance: 0, depositDue: false, flags: [], notes: null, requests: [], ...over,
});
const data = (over: Partial<FrontDeskToday>): FrontDeskToday => ({ today: "2026-12-15", now: "15:30", money: true, arrivals: [], departures: [], transfers: [], roomTypes: [], ...over });
const deskActions = () => ({ onCheckIn: vi.fn(), onPayment: vi.fn(), onCheckOut: vi.fn(), onOpenReservation: vi.fn(), onAssignRoom: vi.fn(), onOpenTransportation: vi.fn() });

describe("Front Desk Today", () => {
  it("shows one all-clear line when nothing is waiting", () => {
    render(<FrontDeskTodayView data={data({})} actions={deskActions()} />);
    expect(screen.getByText(/All clear/)).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 4 })).toHaveLength(0);
  });

  it("links each late, owing and departing guest to its action", () => {
    const actions = deskActions();
    render(<FrontDeskTodayView actions={actions} data={data({
      arrivals: [arrival({ id: "L", guestName: "Late Guest", minutesLate: 95 }), arrival({ id: "P", guestName: "Owing Guest", hasRoom: true, roomNumber: "204", balance: 3200, depositDue: true })],
      departures: [{ id: "D1", reference: "HVN-9", guestName: "Owes On Leaving", roomNumber: "301", balance: 500, overdue: false }, { id: "D2", reference: "HVN-8", guestName: "Ready To Leave", roomNumber: "302", balance: 0, overdue: true }],
      roomTypes: [{ type: "Deluxe King", arrivals: 2, ready: 1, preparing: 1 }],
    })} />);
    const late = screen.getByRole("region", { name: /Late arrivals/ });
    expect(within(late).getByText("1 h 35 min late")).toBeTruthy();
    fireEvent.click(within(late).getByRole("button", { name: "Check in Late Guest" }));
    expect(actions.onCheckIn).toHaveBeenCalledWith(expect.objectContaining({ id: "L", guest_name: "Late Guest" }));
    fireEvent.click(within(late).getByRole("button", { name: "Assign a room to Late Guest" }));
    expect(actions.onAssignRoom).toHaveBeenCalled();
    const owing = screen.getByRole("region", { name: /Payment due on arrival/ });
    expect(within(owing).getByText(/3,200\.00 due · deposit not paid/)).toBeTruthy();
    fireEvent.click(within(owing).getByRole("button", { name: "Take payment from Owing Guest" }));
    expect(actions.onPayment).toHaveBeenCalledWith(expect.objectContaining({ id: "P", confirmation_number: "HVN-1" }));
    const departures = screen.getByRole("region", { name: /Still to check out/ });
    fireEvent.click(within(departures).getByRole("button", { name: "Take payment from Owes On Leaving" }));
    fireEvent.click(within(departures).getByRole("button", { name: "Check out Ready To Leave" }));
    expect(actions.onCheckOut).toHaveBeenCalledWith(expect.objectContaining({ id: "D2", balance: 0 }));
    expect(screen.getByRole("alert").textContent).toContain("Deluxe King: 2 arrivals, 1 ready, 1 being prepared");
    expect(screen.getByText("Short by 1")).toBeTruthy();
  });

  it("gives the Manager the lists without money or front desk actions", () => {
    const actions = { onOpenReservation: vi.fn(), onAssignRoom: vi.fn(), onOpenTransportation: vi.fn() };
    render(<FrontDeskTodayView actions={actions} data={data({ money: false,
      arrivals: [arrival({ minutesLate: 30, balance: null, flags: [{ type: "do_not_rent", instructions: null }, { type: "vip", instructions: "Champagne on arrival" }] })],
      departures: [{ id: "D1", reference: "HVN-9", guestName: "Leaving Guest", roomNumber: "301", balance: null, overdue: false }],
    })} />);
    expect(screen.queryByRole("region", { name: /Payment due/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Check in|Take payment|Check out/ })).toBeNull();
    const notes = screen.getByRole("region", { name: /VIP and guest notes/ });
    expect(within(notes).getAllByText(/^(VIP|Do Not Rent.*)$/).map(node => node.textContent)).toEqual(["Do Not Rent: Manager decision needed", "VIP"]);
    expect(within(notes).getByText("Champagne on arrival")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("region", { name: /Late arrivals/ })).getByRole("button", { name: "Open booking for Ana Cruz" }));
    expect(actions.onOpenReservation).toHaveBeenCalledWith("RSV-1");
    expect(screen.getByRole("region", { name: /Still to check out/ }).textContent).not.toMatch(/due|₱/);
  });

  it("shows four rows per list until asked for the rest", () => {
    const arrivals = Array.from({ length: 6 }, (_, index) => arrival({ id: `A${index}`, guestName: `Guest ${index}`, minutesLate: 60 - index }));
    render(<FrontDeskTodayView actions={deskActions()} data={data({ arrivals })} />);
    const late = screen.getByRole("region", { name: /Late arrivals/ });
    expect(within(late).getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(within(late).getByRole("button", { name: "Show all 6" }));
    expect(within(late).getAllByRole("listitem")).toHaveLength(6);
  });

  it("lists transfers by time and hides the section when transfers are unavailable", () => {
    const actions = deskActions();
    const { rerender } = render(<FrontDeskTodayView actions={actions} data={data({ transfers: [
      { id: "T1:out", reservationId: "RSV-1", guestName: "Ana Cruz", kind: "pickup", time: "16:00", from: "NAIA Terminal 3", to: "Haven Hotel", passengers: 2, status: "SCHEDULED", driver: null },
    ] })} />);
    const transfers = screen.getByRole("region", { name: /Transfers today/ });
    expect(transfers.textContent).toContain("16:00 · Pickup · Ana Cruz");
    expect(transfers.textContent).toContain("No driver yet");
    fireEvent.click(within(transfers).getByRole("button", { name: "Open transportation for Ana Cruz" }));
    expect(actions.onOpenTransportation).toHaveBeenCalled();
    rerender(<FrontDeskTodayView actions={actions} data={data({ transfers: null })} />);
    expect(screen.queryByRole("region", { name: /Transfers today/ })).toBeNull();
  });

  it("loads the list and offers a retry when loading fails", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Today's front desk list is temporarily unavailable." }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: data({}) }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<FrontDeskTodayPanel actions={deskActions()} />);
    expect(await screen.findByText("Today's front desk list is temporarily unavailable.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText(/All clear/)).toBeTruthy());
    expect(screen.getByText(/updated 15:30/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/front-desk/today", { cache: "no-store" });
  });
});
