import { describe, expect, it } from "vitest";
import { bookingPayment, bookingState, stayLabel } from "./booking-presentation";
import type { RackReservation } from "./room-rack";

const stay: RackReservation = { id: "1", guest_name: "Test guest", room_type: "Twin", status: "confirmed",
  payment_status: "paid", check_in: "2026-12-31", check_out: "2027-01-01", room_id: "RM-1" };
const assessment = { checkIn: [], checkOut: [], checkInDate: stay.check_in, checkOutDate: stay.check_out,
  assessedAt: "", reservationVersion: "", checkInTime: "" };

describe("Booking list presentation", () => {
  it("only claims settlement for paid, known zero balances", () => {
    expect(bookingPayment(stay).title).toBe("Balance unavailable");
    expect(bookingPayment({ ...stay, folio_balance: 0 }).title).toBe("Settled");
    expect(bookingPayment({ ...stay, folio_balance: 0, payment_status: "unpaid" }).title).toBe("Unpaid");
    expect(bookingPayment({ ...stay, folio_balance: -90 }).title).toMatch(/credit$/);
    expect(bookingPayment({ ...stay, folio_balance: 1200 }).title).toMatch(/due$/);
    expect(bookingPayment({ ...stay, payment_status: "pending_verification", folio_balance: 87 }).note).toBe("Verification pending");
  });

  it("keeps night counts correct over year boundaries", () => {
    expect(stayLabel(stay)).toMatch(/1 night$/);
    expect(stayLabel({ ...stay, check_out: "2027-01-03" })).toMatch(/3 nights$/);
    expect(stayLabel({ ...stay, check_out: "invalid" })).toBe("Stay dates unavailable");
  });

  it("reserves strong actions for an assessed arrival and operational checkout", () => {
    const state = (operate: boolean, row = stay) => bookingState(row, stay.check_in, [], new Set(), operate, assessment);
    expect(state(true).task).toMatchObject({ destination: "arrival", priority: true });
    expect(bookingState(stay, stay.check_in, [], new Set(), true).task.priority).toBeFalsy();
    const due = { ...stay, status: "checked_in", check_out: stay.check_in };
    expect(state(true, due).task).toMatchObject({ destination: "checkout", priority: true });
    expect(state(false, due).task.destination).toBe("booking");
    expect(state(false).task.destination).toBe("booking");
    expect(state(true, { ...stay, status: "cancelled" }).flag).toBeNull();
  });
});
