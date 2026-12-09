// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GuestRequestForm } from "./guest-request-form";
import { TransportationRequestForm } from "./transportation-request-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);

const reservation = { id: "reservation-1", confirmation_number: "BK-10487", room_type: "Deluxe King", check_in: "2026-11-29", check_out: "2026-12-02", guests: 2 };

describe("guest modal actions", () => {
  it("keeps guest request submission in the modal footer", () => {
    render(<GuestRequestForm reservations={[reservation]} options={[{ value: "blankets", label: "Extra blankets" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Make a request" }));
    const dialog = screen.getByRole("dialog", { name: "Make a request" });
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
