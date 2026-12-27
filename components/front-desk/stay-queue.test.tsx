// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hotelToday } from "@/lib/booking";
import { StayQueue } from "./stay-queue";

const stay = {
  id: "one", guest_name: "Ana Cruz", confirmation_number: "HV-101", room_number: "205", room_id: "r205",
  check_in: hotelToday(), check_out: hotelToday(), identity_status: "verified", status: "confirmed", folio_balance: 0,
};
const daily = [
  stay,
  { ...stay, id: "two", guest_name: "Mika Reyes", confirmation_number: "HV-102", room_number: "301", identity_status: "pending" },
  { ...stay, id: "three", guest_name: "Ria Reyes", status: "checked_in", folio_balance: 1250 },
  { ...stay, id: "four", guest_name: "Sam Lim", status: "checked_in", check_out: "2020-01-01" },
  { ...stay, id: "five", guest_name: "Anna Uy", status: "checked_out" },
  { ...stay, id: "six", guest_name: "Ian Uy", status: "pending" },
  { ...stay, id: "seven", guest_name: "Luca Sy", check_in: "2100-01-01" },
];
function setup(mode: "arrival" | "departure") {
  const select = vi.fn(async () => true);
  const fetch = vi.fn(async () => Response.json({ data: { daily } }));
  vi.stubGlobal("fetch", fetch);
  render(<StayQueue mode={mode} currentId="one" onSelect={select} />);
  return { select, fetch };
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("Stay queue", () => {
  it("opens on demand and searches due confirmed stays by room, guest or booking reference", async () => {
    const { select, fetch } = setup("arrival");
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Search arrivals" }));
    await screen.findByText("Ana Cruz");
    expect(screen.queryByText(/Anna Uy|Ian Uy|Luca Sy|Ria Reyes/)).toBeNull();
    const search = screen.getByRole("searchbox");
    for (const value of ["301", "HV-102", "mika"]) {
      fireEvent.change(search, { target: { value } });
      expect(screen.getByText("Mika Reyes")).toBeTruthy();
      expect(screen.queryByText("Ana Cruz")).toBeNull();
    }
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    fireEvent.click(screen.getByRole("button", { name: "Needs attention" }));
    expect(screen.queryByText("Ana Cruz")).toBeNull();
    fireEvent.click(screen.getByText("Mika Reyes"));
    expect(select).toHaveBeenCalledWith("two", "Mika Reyes");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps overdue stays, retries failed reads and stays open when selection fails", async () => {
    const { select, fetch } = setup("departure");
    fetch.mockResolvedValueOnce(Response.json({ error: "Unavailable" }, { status: 503 }));
    fireEvent.click(screen.getByRole("button", { name: "Search departures" }));
    fireEvent.click(await screen.findByText("Retry"));
    await screen.findByText("Past checkout");
    expect(screen.queryByText("Ana Cruz")).toBeNull();
    expect(screen.getByText(/1,250.00 due/)).toBeTruthy();
    select.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByText("Sam Lim"));
    await screen.findByRole("alert");
    expect(screen.getByText("Sam Lim")).toBeTruthy();
  });
});
