// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GuestReviews, PaymentMethods, RatingBadge } from "./booking-trust";
import { buildBookingReviews } from "@/lib/stay-reviews";

afterEach(cleanup);

const rows = [
  { id: "1", rating: 5, comment: "Spotless and quiet room.", created_at: "2026-12-01", roomType: "Garden Twin", guestName: "Maria Santos", checkOut: "2026-11-20" },
  { id: "2", rating: 4, comment: "Friendly Front Desk team.", created_at: "2026-11-10", roomType: "Deluxe King", guestName: "Jun dela Cruz", checkOut: "2026-11-02" },
  { id: "3", rating: 2, comment: "Noisy aircon the first night.", created_at: "2026-10-20", roomType: "Garden Twin", guestName: "Ana Reyes", checkOut: "2026-10-15" },
  { id: "4", rating: 5, comment: "Would stay again for sure.", created_at: "2026-10-01", roomType: "Garden Twin", guestName: "Leo", checkOut: null },
];

describe("booking reviews", () => {
  it("averages per room type and keeps the newest three, names masked", () => {
    const reviews = buildBookingReviews(rows);
    expect(reviews.hotel).toEqual({ average: 4, count: 4 });
    expect(reviews.byType["Garden Twin"]).toEqual({ average: 4, count: 3 });
    expect(reviews.byType["Deluxe King"]).toEqual({ average: 4, count: 1 });
    expect(reviews.latest.map(r => r.id)).toEqual(["1", "2", "3"]);
    expect(reviews.latest[0].guestName).toBe("Maria S.");
    expect(reviews.latestByType["Garden Twin"].map(r => r.id)).toEqual(["1", "3", "4"]);
  });

  it("shows every review, low ratings included, with stars read out", () => {
    const reviews = buildBookingReviews(rows);
    render(<GuestReviews id="r" title="What guests say" summary={reviews.hotel} reviews={reviews.latest} />);
    expect(screen.getByRole("heading", { name: "What guests say" })).toBeTruthy();
    expect(screen.getByText("4 reviews")).toBeTruthy();
    expect(screen.getByRole("img", { name: "2 out of 5 stars" })).toBeTruthy();
    expect(screen.getAllByText("Verified stay")).toHaveLength(3);
  });

  it("renders nothing without reviews", () => {
    const { container } = render(<><GuestReviews id="r" title="x" summary={{ average: 0, count: 0 }} reviews={[]} /><RatingBadge summary={{ average: 0, count: 0 }} /></>);
    expect(container.innerHTML).toBe("");
  });

  it("names the rating and review count on a room type", () => {
    render(<RatingBadge summary={{ average: 4.5, count: 1 }} />);
    expect(screen.getByText("4.5")).toBeTruthy();
    expect(screen.getByText("· 1 review")).toBeTruthy();
  });
});

describe("ways to pay", () => {
  it("lists GCash and Maya for the online deposit and card or cash at the hotel", () => {
    render(<PaymentMethods />);
    expect(screen.getByRole("img", { name: "GCash" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Maya" })).toBeTruthy();
    expect(screen.getByText("Card")).toBeTruthy();
    expect(screen.getByText("Cash")).toBeTruthy();
  });

  it("hides the online wallets when online deposits are off", () => {
    render(<PaymentMethods online={false} />);
    expect(screen.queryByRole("img", { name: "GCash" })).toBeNull();
    expect(screen.getByText("At the hotel")).toBeTruthy();
  });
});
