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
    fireEvent.click(screen.getByRole("button", { name: "Plan a ride" }));
    const dialog = screen.getByRole("dialog", { name: "Plan a ride" });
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
    fireEvent.click(screen.getByRole("button", { name: "Plan a ride" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Plan a ride" }));
    const form = screen.getByRole("dialog").querySelector("form")!;
    fireEvent.change(screen.getByLabelText("Pickup location"), { target: { value: "Terminal 3" } });
    fireEvent.change(screen.getByLabelText("Pickup time"), { target: { value: "14:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText(/Special instructions/), { target: { value: "Meet at gate 5" } });
    fireEvent.click(screen.getByLabelText("Help with luggage"));
    fireEvent.change(screen.getByLabelText("Passenger name"), { target: { value: "Demo rider" } });
    fireEvent.change(screen.getByLabelText("Contact number"), { target: { value: "+12025550101" } });
    fireEvent.change(screen.getByLabelText("Number of bags"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByLabelText(/I agree to share/));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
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

  it("checks both legs, reviews the ride and returns to server-rejected fields without losing input", async () => {
    const post = vi.fn().mockResolvedValueOnce(Response.json({
      fields: { pickupTime: "Please choose a later pickup." },
    }, { status: 400 }));
    vi.stubGlobal("fetch", post);
    render(<TransportationRequestForm reservations={[{ ...current, passenger: { name: "Demo passenger", phone: "+12025550101" } }]}
      hotelLabel="HAVEN" today={current.check_in} reservationSelected openInitially />);
    const form = (await screen.findByRole("dialog")).querySelector("form")!;
    const input = (name: string) => form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    const enter = (name: string, value: string) => fireEvent.change(input(name), { target: { value } });
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(screen.getByLabelText("Round trip"));
    click("Arrival pickup location NAIA Terminal 3");
    click("Departure destination NAIA Terminal 1");
    enter("pickupTime", "15:30");
    enter("returnDate", current.check_in);
    enter("returnTime", "15:00");
    click("Continue");
    expect(screen.getByText("Choose a time after pickup.")).toBeTruthy();
    enter("returnTime", "16:30");
    click("Continue");
    enter("passengerCount", "6");
    expect(screen.queryByRole("option", { name: "4-seater" })).toBeNull();
    enter("vehicleSeats", "6");
    click("Review");
    expect(screen.getByText("NAIA Terminal 3")).toBeTruthy();
    expect(screen.getByText("NAIA Terminal 1")).toBeTruthy();
    click("Send ride request");
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(input("sharingEnabled"));
    click("Send ride request");
    await screen.findByRole("dialog", { name: "Plan a ride" });
    expect(input("pickupTime").getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById("request-pickupTime-error")?.textContent).toBeTruthy();
    expect(input("pickupTime").value).toBe("15:30");
    expect(input("returnTime").value).toBe("16:30");
    expect(JSON.parse(post.mock.calls[0][1].body)).toMatchObject({
      reservationId: current.id, serviceType: "ROUND_TRIP", pickupLocation: "NAIA Terminal 3",
      returnLocation: "NAIA Terminal 1", fleetPickup: { sharingEnabled: true, vehicleSeats: "6" },
    });
    enter("pickupTime", "15:45");
    click("Continue");
    click("Review");
    expect(input("sharingEnabled").checked).toBe(false);
  });

  it("retains the selected stay when paging request history", () => {
    render(<ReservationHistoryFooter page={1} pageCount={2} start={1} end={10} total={11}
      reservationId={current.id} noun="request batches" />);
    fireEvent.click(screen.getByRole("button", { name: "Next page of request batches" }));
    expect(router.replace).toHaveBeenCalledWith("/account/requests?reservation=reservation-1&page=2", { scroll: false });
  });
});
