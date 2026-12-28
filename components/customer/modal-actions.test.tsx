// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { GuestRequestForm } from "./guest-request-form";
import { TransportationRequestForm } from "./transportation-request-form";
import { ReservationHistoryFooter } from "./reservation-history-footer";

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/account/requests" }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const reservation = { id: "reservation-1", confirmation_number: "BK-10487", room_type: "Deluxe King", check_in: "2026-11-29", check_out: "2026-12-02", guests: 2 };

describe("guest modal actions", () => {
  it("keeps guest request submission in the modal footer", () => {
    render(<GuestRequestForm reservations={[reservation]} options={[{ value: "blankets", label: "Extra blankets" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Make a request" }));
    fireEvent.click(screen.getByLabelText("Extra blankets"));
    fireEvent.click(screen.getByRole("button", { name: "Review request" }));
    const dialog = screen.getByRole("dialog", { name: "Review request" });
    expect(dialog.querySelector(".modal-footer button[type=submit]")).toBeTruthy();
    expect(dialog.querySelector(".modal-body button[type=submit]")).toBeNull();
  });

  it("keeps transportation submission in the modal footer", () => {
    render(<TransportationRequestForm reservations={[reservation]} hotelLabel="HAVEN Hotel" today="2026-11-29" reservationSelected={false} openInitially={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Request transportation" }));
    const dialog = screen.getByRole("dialog", { name: "Request transportation" });
    expect(dialog.querySelector(".modal-footer button[type=submit]")).toBeTruthy();
    expect(dialog.querySelector(".modal-body button[type=submit]")).toBeNull();
  });
});

describe("stay-specific guest services", () => {
  const current = { ...reservation, status: "checked_in", room_number: "305" };
  const upcoming = {
    ...reservation, id: "reservation-2", confirmation_number: "BK-20921",
    status: "confirmed", room_number: "412", check_in: "2027-02-12", check_out: "2027-02-16",
  };
  const options = [{ value: "extra_towels", label: "Extra towels" }];

  it("opens a scoped request, submits that stay and links the guest back to its history", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [] }));
    vi.stubGlobal("fetch", fetcher);
    render(<GuestRequestForm reservations={[current]} options={options} openInitially />);
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByText("Room 305 · Deluxe King")).toBeTruthy();
    expect(sheet.getByText("BK-10487")).toBeTruthy();
    expect(sheet.queryByRole("combobox")).toBeNull();
    fireEvent.click(sheet.getByLabelText("Extra towels"));
    fireEvent.click(sheet.getByRole("button", { name: "Review request" }));
    fireEvent.click(sheet.getByRole("button", { name: "Submit request" }));
    await screen.findByText("Submitted — Front Desk will review");
    expect(JSON.parse(fetcher.mock.calls[0][1].body).reservationId).toBe(current.id);
    expect(screen.getByRole("status").textContent).toContain("BK-10487");
    fireEvent.click(screen.getByRole("button", { name: "View request history" }));
    expect(router.replace).toHaveBeenCalledWith("/account/requests?reservation=reservation-1#request-history");
  });

  it("prefers an occupied stay to a later booking of the same type without revealing a future room assignment", () => {
    render(<GuestRequestForm reservations={[upcoming, current]} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "Make a request" }));
    const select = screen.getByRole("combobox", { name: /Reservation/ }) as HTMLSelectElement;
    expect(select.value).toBe(current.id);
    const nextStay = screen.getByRole("option", { name: /Feb.*2027.*BK-20921/ });
    expect(nextStay.textContent).not.toContain("412");
    fireEvent.change(select, { target: { value: upcoming.id } });
    expect(select.value).toBe(upcoming.id);
  });

  it("waits for a stay before showing the ride schedule when two future bookings qualify", () => {
    render(<TransportationRequestForm reservations={[upcoming, reservation]} hotelLabel="HAVEN"
      today="2026-11-29" reservationSelected={false} openInitially={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Request transportation" }));
    const select = screen.getByRole("combobox", { name: /Reservation/ }) as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(document.querySelector('[name="pickupDate"]')).toBeNull();
    fireEvent.change(select, { target: { value: upcoming.id } });
    const date = document.querySelector<HTMLInputElement>('[name="pickupDate"]')!;
    expect([date.min, date.max]).toEqual([upcoming.check_in, upcoming.check_out]);
  });

  it("clears trip details and Fleet consent when switching to another stay", () => {
    render(<TransportationRequestForm reservations={[current, upcoming]} hotelLabel="HAVEN"
      today="2026-11-29" reservationSelected={false} openInitially={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Request transportation" }));
    const form = screen.getByRole("dialog").querySelector("form")!;
    fireEvent.change(screen.getByLabelText("Pickup location"), { target: { value: "Terminal 3" } });
    fireEvent.change(screen.getByLabelText("Pickup time"), { target: { value: "14:00" } });
    fireEvent.change(screen.getByLabelText(/Special instructions/), { target: { value: "Meet at gate 5" } });
    fireEvent.click(screen.getByLabelText("Help with luggage"));
    fireEvent.click(screen.getByLabelText(/I agree to share/));
    fireEvent.change(screen.getByRole("combobox", { name: /Reservation/ }), { target: { value: upcoming.id } });
    const draft = new FormData(form);
    expect(draft.get("reservationId")).toBe(upcoming.id);
    expect(draft.get("pickupDate")).toBe(upcoming.check_in);
    expect(draft.get("pickupLocation")).toBe("");
    expect(draft.get("pickupTime")).toBe("");
    expect(draft.get("specialInstructions")).toBe("");
    expect(draft.has("ridePreference")).toBe(false);
    expect(draft.has("sharingEnabled")).toBe(false);
    expect(screen.queryByLabelText("Number of bags")).toBeNull();
  });

  it("retains the selected stay when paging request history", () => {
    render(<ReservationHistoryFooter page={1} pageCount={2} start={1} end={10} total={11}
      reservationId={current.id} noun="request batches" />);
    fireEvent.click(screen.getByRole("button", { name: "Next page of request batches" }));
    expect(router.replace).toHaveBeenCalledWith("/account/requests?reservation=reservation-1&page=2", { scroll: false });
  });
});
