// @vitest-environment jsdom
// Availability badge contracts for the shared RoomResults list: real counts,
// the 1-unit singular, the sold-out Unavailable state with Select disabled,
// browse-mode guidance, and card/details count agreement (same room object).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatPeso } from "@/lib/format";
import { RoomResults } from "./room-results";
import { CHOOSE_DATES_EVENT } from "./availability-guide";

const base = {
  id: "deluxe-king",
  name: "Deluxe King",
  description: "King bed, clean contemporary finishes.",
  maxGuests: 2,
  beds: "1 king bed",
  sizeSqm: 32,
  amenities: ["Free Wi-Fi", "Air conditioning"],
  photos: ["https://images.unsplash.com/photo-a?q=80&w=1600&auto=format&fit=crop"],
  nightlyRate: 6400,
};

const priced = (availableUnits: number) => ({ ...base, nights: 2, subtotal: 12800, availableUnits });
const browse = { ...base };

// Modal reads matchMedia during render; jsdom does not provide it.
beforeEach(() => {
  if (typeof window.matchMedia !== "function") {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    });
  }
});
afterEach(cleanup);

const stay = { checkIn: "2027-01-04", checkOut: "2027-01-06", guests: 2 };
const order = () => {
  const buttons = Array.from(document.querySelectorAll<HTMLElement>("[data-choice]"));
  return buttons.length ? buttons.map(el => el.dataset.choice) : [screen.getByRole("article").dataset.roomType];
};

describe("stay rules in search results", () => {
  it("keeps a blocked room visible, says why, and offers the longer stay", () => {
    render(<RoomResults rooms={[{ ...priced(3), stayBlock: { reason: "STAY_MIN_NIGHTS", minimum: 3 } }]} stay={stay} searchHref="/booking/search" hrefFor={() => "/booking/rooms/x"} />);
    expect(screen.getByText("Needs at least 3 nights for these dates.")).toBeTruthy();
    expect(screen.getByText("Date limit")).toBeTruthy();
    expect(screen.queryByText("Unavailable")).toBeNull();
    expect(screen.queryByRole("link", { name: /Choose this type/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Make it 3 nights" }).getAttribute("href")).toBe("/booking/search?checkIn=2027-01-04&checkOut=2027-01-07&guests=2");
  });
  it("asks for other dates when a longer stay would not help", () => {
    render(<RoomResults rooms={[{ ...priced(3), stayBlock: { reason: "STAY_CLOSED_TO_ARRIVAL", date: "2027-01-04" } }]} stay={stay} searchHref="/booking/search" hrefFor={() => "/x"} />);
    expect(screen.getByRole("link", { name: /Change dates/ })).toBeTruthy();
  });
  it("says sold out, not the rule, when no room is free", () => {
    render(<RoomResults rooms={[{ ...priced(0), stayBlock: { reason: "STAY_CLOSED_TO_ARRIVAL", date: "2026-12-24" } }, { ...priced(2), id: "free", name: "Free" }]} stay={stay} hrefFor={() => "/booking/rooms/x"} />);
    expect(screen.queryByText(/No check-in/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Deluxe King.*Unavailable/ }));
    expect(screen.getByRole("article").textContent).toContain("Unavailable");
    expect(screen.getByText("No Deluxe King is free for Jan 4 to 6.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Try other dates/ })).toBeTruthy();
  });
  it("shows one message when nothing is free", () => {
    render(<RoomResults rooms={[priced(0)]} stay={stay} hrefFor={() => "/x"} />);
    expect(screen.getByRole("heading", { name: "No rooms available for this stay" })).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
  });
});

describe("room order and filter", () => {
  const rooms = [
    { ...priced(0), id: "sold", name: "Sold out", subtotal: 1000 },
    { ...priced(1), id: "twin", name: "Twin", beds: "2 twin beds", subtotal: 9000, nightlyRate: 4200, sizeSqm: 28 },
    { ...priced(3), id: "suite", name: "Suite", maxGuests: 4, subtotal: 9500, nightlyRate: 3400, sizeSqm: 48 },
    { ...priced(2), subtotal: 11000, nightlyRate: 3000 },
  ];
  it("sorts by the whole stay, size or guests, keeps sold-out rooms last and preserves the stay", () => {
    render(<RoomResults rooms={rooms} resultSummary="4 room types · 6 rooms available" stay={stay} hrefFor={name => `/booking/rooms/${name}?checkIn=2027-01-04&checkOut=2027-01-06&guests=2`} />);
    const sort = screen.getByLabelText("Sort rooms by");
    expect(screen.getByText("4 room types · 6 rooms available")).toBeTruthy();
    expect(order()).toEqual(["Twin", "Suite", "Deluxe King", "Sold out"]);
    for (const [value, expected] of [["highest", ["Deluxe King", "Suite", "Twin", "Sold out"]], ["size", ["Suite", "Deluxe King", "Twin", "Sold out"]], ["guests", ["Suite", "Twin", "Deluxe King", "Sold out"]]] as const) {
      fireEvent.change(sort, { target: { value } }); expect(order()).toEqual(expected);
    }
    expect(screen.getAllByRole("link", { name: /Choose this type/ })[0].getAttribute("href")).toBe("/booking/rooms/Suite?checkIn=2027-01-04&checkOut=2027-01-06&guests=2");
  });
  it("switches a single gallery without losing the stay or sending a sold-out guest to booking", () => {
    render(<RoomResults rooms={rooms} stay={stay} hrefFor={name => `/rooms/${name}?guests=2`} severalRoomsHref="/several" />);
    const suite = screen.getByRole("button", { name: /Suite/ });
    fireEvent.click(suite);
    expect(suite.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Choose this type" }).getAttribute("href")).toBe("/rooms/Suite?guests=2");
    expect(screen.getByRole("link", { name: /Book several/ }).getAttribute("href")).toBe("/several");
    fireEvent.click(screen.getByRole("button", { name: /Sold out/ }));
    expect(screen.queryByRole("link", { name: "Choose this type" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    expect(screen.queryByRole("link", { name: /Book this room/ })).toBeNull();
  });
  it("filters by bed", () => {
    render(<RoomResults rooms={rooms} stay={stay} hrefFor={() => "/x"} />);
    fireEvent.change(screen.getByLabelText("Bed type"), { target: { value: "Twin" } });
    expect(order()).toEqual(["Twin"]);
    expect(screen.getByText("1 of 4 room types shown")).toBeTruthy();
  });
  it("opens the date editor from an undated room detail, closing the dialog", () => {
    render(<RoomResults rooms={[browse]} hrefFor={() => "#book-form"} />);
    let opened = false;
    window.addEventListener(CHOOSE_DATES_EVENT, () => { opened = true; }, { once: true });
    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    fireEvent.click(screen.getByRole("link", { name: "Choose your dates" }));
    expect(opened).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("puts the room the guest came for first", () => {
    render(<RoomResults rooms={rooms} stay={stay} focusRoomType="Suite" hrefFor={() => "/x"} />);
    expect(order()[0]).toBe("Suite");
    expect(screen.getByText("Selected from homepage")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Sort rooms by"), { target: { value: "lowest" } });
    expect(order()[0]).toBe("Twin");
  });
});

describe("what the price buys", () => {
  const twin = { ...browse, id: "twin", name: "Twin", beds: "2 twin beds", nightlyRate: 5800, sizeSqm: 28, amenities: ["Garden view", "Wi-Fi"] };
  const king = { ...browse, amenities: ["City view", "Wi-Fi", "Bathtub"] };
  it("explains each step up from the next cheaper room that is free", () => {
    render(<RoomResults rooms={[king, twin]} hrefFor={() => "#book-form"} />);
    expect(screen.getByText(/Our lowest price\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Deluxe King/ }));
    expect(screen.getByText("City view")).toBeTruthy();
    expect(screen.getByText(/more than Twin/).textContent).toBe(`${formatPeso(600)} a night more than Twin · 4 m² bigger, a king bed and bathtub.`);
  });
  it("never compares with a sold-out room", () => {
    render(<RoomResults rooms={[{ ...twin, nights: 2, subtotal: 11600, availableUnits: 0 }, priced(2)]} stay={stay} hrefFor={() => "/x"} />);
    expect(screen.queryByText(/more than Twin/)).toBeNull();
    expect(screen.getByText(/Lowest price for your stay\./)).toBeTruthy();
  });
  it("compares two rooms by what differs and what is the same", () => {
    render(<RoomResults rooms={[king, twin]} hrefFor={() => "#book-form"} />);
    fireEvent.click(screen.getByRole("button", { name: /Compare rooms with Twin/ }));
    const dialog = screen.getByRole("dialog", { name: "Compare two rooms" });
    expect(dialog.textContent).toContain(`Twin costs ${formatPeso(600)} less a night.`);
    expect(dialog.textContent).toContain("Same in both: Up to 2, Wi-Fi.");
    expect(screen.getByRole("table").textContent).toContain("Nothing extraBathtub");
    fireEvent.change(screen.getByLabelText("First room"), { target: { value: "deluxe-king" } });
    expect(screen.getByLabelText<HTMLSelectElement>("Second room").value).toBe("twin");
  });
});

describe("prices and counts", () => {
  const terms = { taxes: "Taxes and service charge included", cancellation: "Free cancellation until Jan 6, 2027, 11:59 PM" };
  it("shows the stay total, the nightly rate, the real count and the terms in details", () => {
    render(<RoomResults rooms={[priced(1)]} stay={stay} priceTerms={terms} hrefFor={() => "/book"} />);
    expect(screen.getByText(formatPeso(12800))).toBeTruthy();
    expect(screen.getByText(`2 nights · ${formatPeso(6400)} a night`)).toBeTruthy();
    expect(screen.getByText("1 available")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    expect(document.querySelector(".modal-aside")!.textContent).toContain(terms.cancellation);
  });
  it("shows the catalog rate without claiming availability", () => {
    render(<RoomResults rooms={[browse]} hrefFor={() => "#book-form"} />);
    expect(screen.getByRole("link", { name: /Choose dates/ })).toBeTruthy();
    expect(screen.queryByText(/available/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Choose this type/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Compare/ })).toBeNull();
  });
});
