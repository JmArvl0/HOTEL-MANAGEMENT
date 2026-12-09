import { describe, expect, it } from "vitest";
import { accountingBookingPage, buildBookingPage } from "./front-office-booking-fallback";

const today = "2026-12-04";
const reservation = (number: number, status: string, checkIn = "2026-12-04", checkOut = "2026-12-06") => ({
  id: `00000000-0000-0000-0000-${String(number).padStart(12, "0")}`,
  confirmation_number: `HVN-${number}`,
  guest_name: `Guest ${number}`,
  room_type: "Deluxe",
  room_id: null,
  room_number: null,
  check_in: checkIn,
  check_out: checkOut,
  payment_status: "paid",
  identity_status: "verified",
  status,
  created_at: `2026-11-${String(number).padStart(2, "0")}T00:00:00Z`,
});

describe("booking page compatibility read", () => {
  it("limits the Accounting booking list to its reservation fields", () => {
    const booked = { ...reservation(1, "confirmed"), room_id: "room-1", room_number: "101" };
    const page = buildBookingPage([booked], [], { scope: "history", queue: "all", closed: "all", search: "", page: 1 }, today);
    const accounting = accountingBookingPage(page);
    for (const row of [...accounting.rows, ...accounting.daily]) {
      expect(row).toMatchObject({ id: booked.id, guest_name: booked.guest_name, room_type: booked.room_type });
      expect(row).not.toHaveProperty("room_id");
      expect(row).not.toHaveProperty("room_number");
      expect(row).not.toHaveProperty("identity_status");
    }
  });

  it("returns the complete selected-window queue with true counts, daily stays, and known balances", () => {
    const rows = [
      reservation(1, "confirmed"),
      reservation(2, "checked_in", "2026-12-01", "2026-12-04"),
      reservation(3, "confirmed", "2026-12-03", "2026-12-07"),
      reservation(4, "checked_out", "2026-11-01", "2026-11-03"),
    ];
    const page = buildBookingPage(rows, [{ id: "inv-1", reservation_id: rows[0].id, balance: 0 }], {
      scope: "window", from: today, through: "2026-12-10", queue: "all", closed: "all", search: "", page: 1,
    }, today);
    expect(page.total).toBe(2);
    expect(page.rows.map(row => row.id)).toEqual([rows[2].id, rows[0].id]);
    expect(page.counts).toMatchObject({ all: 2, arrivals: 1, upcoming: 0, in_house: 0, departures: 0, closed: 0 });
    expect(page.daily.map(row => row.id)).toEqual([rows[2].id, rows[1].id, rows[0].id]);
    expect(page.rows.find(row => row.id === rows[0].id)?.folio_balance).toBe(0);
    expect(page.rows.find(row => row.id === rows[2].id)?.folio_balance).toBeNull();
  });

  it("searches all history before paging and clamps pages after closed-status filtering", () => {
    const rows = Array.from({ length: 12 }, (_, index) => reservation(index + 1, "checked_out", "2026-09-01", "2026-09-03"));
    rows.push(reservation(13, "cancelled", "2026-09-01", "2026-09-03"));
    const base = { scope: "history" as const, queue: "closed" as const, closed: "checked_out" as const, search: "Guest", page: 2 };
    const page = buildBookingPage(rows, [], base, today);
    expect(page).toMatchObject({ page: 2, total: 12, counts: { all: 13, closed: 13 } });
    expect(page.rows.map(row => row.id)).toEqual([rows[1].id, rows[0].id]);
    expect(buildBookingPage(rows, [], { ...base, page: 99 }, today).page).toBe(2);
    expect(buildBookingPage(rows, [], { ...base, search: rows[0].id, page: 1 }, today).rows.map(row => row.id)).toEqual([rows[0].id]);
    expect(buildBookingPage(rows, [], { ...base, scope: "board", search: "", page: 1 }, today)).toMatchObject({ total: 0, rows: [] });
  });
});
