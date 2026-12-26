import { describe, expect, it } from "vitest";
import { readBooking, wantsBooking } from "./booking-words";

const TODAY = "2026-12-26"; // a Saturday
const read = (text: string) => readBooking(text, TODAY);

describe("reading a booking from a message", () => {
  it.each([
    ["Book QA E2e Maple in room 123", "QA E2e Maple", "123", TODAY, "2026-12-27", 1],
    ["I-book si QA E12E Cruz sa 123A bukas, 2 guests", "QA E12E Cruz", "123A", "2026-12-27", "2026-12-28", 2],
    ["Book QA Team7 Rivera in room 205 for 2 nights", "QA Team7 Rivera", "205", TODAY, "2026-12-28", 1],
    ["Book QA Cruz 123 for 2 guests", "QA Cruz", "", TODAY, "2026-12-27", 2],
    ["Book Juan Dela Cruz in room 203", "Juan Dela Cruz", "203", "2026-12-26", "2026-12-27", 1],
    ["book juan dela cruz sa room 203 bukas", "juan dela cruz", "203", "2026-12-27", "2026-12-28", 1],
    ["ibook mo si Maria Santos sa room 105 bukas hanggang December 30", "Maria Santos", "105", "2026-12-27", "2026-12-30", 1],
    ["Please book Maria Santos in room 301, Dec 28 to 30, 2 guests", "Maria Santos", "301", "2026-12-28", "2026-12-30", 2],
    ["Can you book Ana Reyes in 412 from Dec 30 to Jan 2 for 3 people", "Ana Reyes", "412", "2026-12-30", "2027-01-02", 3],
    ["paki-book po si Kim Ng sa kwarto 210 for two nights", "Kim Ng", "210", "2026-12-26", "2026-12-28", 1],
    ["Room 203, Juan Dela Cruz, i-book mo ngayon, dalawang gabi", "Juan Dela Cruz", "203", "2026-12-26", "2026-12-28", 1],
    ["Make a new reservation for Liza Cruz on Sabado until Monday, room 101", "Liza Cruz", "101", "2026-12-26", "2026-12-28", 1],
    ["Reserve room 508 for Paolo Lim 28 to 30 January", "Paolo Lim", "508", "2027-01-28", "2027-01-30", 1],
    ["Gusto ko i-book si Mayo Santos sa room 203 may 2 guests", "Mayo Santos", "203", "2026-12-26", "2026-12-27", 2],
    ["book a walk-in guest named Peter O'Neil in room 12", "Peter O'Neil", "12", "2026-12-26", "2026-12-27", 1],
  ])("%s", (text, name, room, checkIn, checkOut, guests) => {
    expect(read(text)).toMatchObject({ name, room, checkIn, checkOut, guests });
  });

  it("takes the email and phone of a new guest", () => {
    expect(read("Book Juan Dela Cruz in room 203 tomorrow, juan@example.com, 0917 123 4567")).toEqual({
      name: "Juan Dela Cruz", email: "juan@example.com", phone: "+639171234567", room: "203", checkIn: "2026-12-27", checkOut: "2026-12-28", guests: 1, byPhone: false,
    });
  });
  it("leaves what was not said empty", () => {
    expect(read("I want to book a guest")).toMatchObject({ name: "", room: "", checkIn: TODAY, checkOut: "2026-12-27" });
    expect(read("Book Juan Dela Cruz tomorrow, tumawag siya")).toMatchObject({ name: "Juan Dela Cruz", room: "", byPhone: true });
  });
  it("does not take a question or another job for a booking", () => {
    for (const text of ["How many rooms are booked tonight?", "How do I book a guest?", "Which rooms can guests book?", "Paano mag-book ng guest?", "Cancel the booking of room 203", "Don't book room 203",
      "Book a van for room 203", "What should I do first?", "Is room 101 booked?", "Can guests book room 203 online?", "Are we fully booked on Saturday?"]) expect(wantsBooking(text), text).toBe(false);
  });
});
