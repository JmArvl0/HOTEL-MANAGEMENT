// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import GuestManagementWorkspace from "./guest-management-workspace";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("opens the selected guest when a non-name cell in the directory row is clicked", async () => {
  const rows = [
    { guest: { id: "g1", name: "Ana Reyes", email: "ana@example.test", phone: null, loyalty_tier: "Gold" }, inHouse: true, currentRoom: "201", arrivingToday: false, nextArrival: null, nextRoom: null, lastCheckout: null, flags: [] },
    { guest: { id: "g2", name: "Mark Cruz", email: "mark@example.test", phone: null, loyalty_tier: "Silver" }, inHouse: false, currentRoom: null, arrivingToday: true, nextArrival: "2026-12-03", nextRoom: "308", lastCheckout: null, flags: [] },
  ];
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    const data = url.endsWith("/api/staff/guests") ? { today: "2026-12-03", rows, flagsAvailable: true } : {
      guest: rows.find(row => url.endsWith(row.guest.id))?.guest, stays: [], stayCounts: { current: 0, upcoming: 0, completed: 0, cancelled: 0, noShow: 0 },
      requests: [], transportation: [], assignments: [], approvals: [], requestOptions: [], financial: null, financialVisible: false,
    };
    return Promise.resolve({ ok: true, json: async () => ({ data }) } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  const onBookAgain = vi.fn();
  render(<GuestManagementWorkspace role="front_desk" search="" setSearch={() => {}} onViewReservation={() => {}} onBookAgain={onBookAgain} />);
  const table = await screen.findByRole("table", { name: "Guests" });
  const markRow = within(table).getByText("Mark Cruz").closest("tr")!;
  fireEvent.click(within(markRow).getByText("Arriving today"));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Mark Cruz" })).toBeTruthy());
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/staff/guests/g2"), expect.anything());
  expect(await screen.findByRole("button", { name: "Edit guest profile" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Book again" }));
  expect(onBookAgain).toHaveBeenCalledWith(rows[1].guest);
});
