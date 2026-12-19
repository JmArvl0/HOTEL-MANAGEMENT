// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { BookingIntentProvider, FeaturedStays, HeroBookingForm, HomeBooking, type FeaturedRoom } from "./booking-intent";

vi.mock("next/image", async () => {
  const { default: Image } = await vi.importActual<typeof import("next/image")>("next/image");
  return { default: (props: React.ComponentProps<typeof Image>) => <Image {...props} alt={props.alt} unoptimized /> };
});
const photos = ["https://example.com/room.webp", "https://example.com/room-angle.webp", "https://example.com/bathroom.webp", "https://example.com/window.webp"];
const room: FeaturedRoom = {
  id: "deluxe", name: "Deluxe King", description: "Description saved by the admin.", beds: "1 king bed",
  max_guests: 2, size_sqm: 36, base_rate: "6400", amenities: ["Wi-Fi", "Work desk", "Private bathroom", "Air conditioning", "Extra amenity"], photo_urls: photos,
};
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("homepage catalog recovery", () => {
  it("restores rooms and the hero guest limit once after a failed server read", async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ data: [{ ...room, max_guests: 6 }] }));
    vi.stubGlobal("fetch", request);
    render(<StrictMode><HomeBooking rooms={[]} unavailable timeZone="Asia/Manila"><HeroBookingForm /></HomeBooking></StrictMode>);
    expect(await screen.findByRole("link", { name: "Choose Deluxe King type" })).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>("Guests").options).toHaveLength(6);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("/api/featured-rooms", expect.objectContaining({ cache: "no-store" }));
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("keeps search available for a failed recovery and accepts a manual retry", async () => {
    const request = vi.fn().mockResolvedValueOnce(Response.json({ data: [{ ...room, photo_urls: [null] }] }))
      .mockResolvedValueOnce(Response.json({ data: [room] }));
    vi.stubGlobal("fetch", request);
    render(<HomeBooking rooms={[]} unavailable timeZone="Asia/Manila">{null}</HomeBooking>);
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByRole("link", { name: "Search rooms" }).getAttribute("href")).toBe("/booking/search");
    expect(screen.queryByRole("article")).toBeNull();
    fireEvent.click(retry);
    expect(await screen.findByRole("article")).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("accepts both populated and intentionally empty catalogs without a browser request", () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const { rerender } = render(<HomeBooking rooms={[room]} unavailable={false} timeZone="Asia/Manila">{null}</HomeBooking>);
    expect(screen.getByRole("article")).toBeTruthy();
    rerender(<HomeBooking rooms={[]} unavailable={false} timeZone="Asia/Manila">{null}</HomeBooking>);
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.queryByText("Try again")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });
});

describe("Featured Stays", () => {
  it("shows every catalog room with saved copy, facts, rate and the first four highlights", () => {
    render(<FeaturedStays rooms={[room, ...[2, 3, 4, 5].map(i => ({ ...room, id: String(i), name: `Room ${i}` }))]} />);
    expect(screen.getAllByRole("article")).toHaveLength(5);
    const first = within(screen.getAllByRole("article")[0]);
    expect(first.getByText(room.description)).toBeTruthy();
    expect(first.getByText("1 king bed · 36 m² · Up to 2 guests")).toBeTruthy();
    expect(first.getByText("₱6,400")).toBeTruthy();
    expect(within(first.getByRole("list", { name: "Deluxe King highlights" })).getAllByRole("listitem")).toHaveLength(4);
    expect(first.queryByText("Extra amenity")).toBeNull();
    expect(first.getByRole("link", { name: "Choose Deluxe King type" }).getAttribute("href")).toBe("/booking/rooms/Deluxe%20King?roomType=Deluxe+King");
  });

  it("uses uploaded photos in their saved order and switches to the bathroom without navigating", () => {
    render(<FeaturedStays rooms={[room]} />);
    const main = screen.getByRole("button", { name: "Open Deluxe King photo gallery" });
    expect(main.querySelector("img")?.getAttribute("src")).toBe(photos[0]);
    const bathroom = screen.getByRole("button", { name: "View photo 3 of Deluxe King" });
    bathroom.focus();
    fireEvent.click(bathroom);
    expect(main.querySelector("img")?.getAttribute("src")).toBe(photos[2]);
    expect(bathroom.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(bathroom);
    fireEvent.click(main);
    expect(screen.getByRole("dialog", { name: "Deluxe King photo gallery" })).toBeTruthy();
    expect(screen.getByText("Deluxe King · Photo 3 of 4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByAltText("Deluxe King room photo 4").getAttribute("src")).toBe(photos[3]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("uses the generated whole-room and bathroom sample gallery only when uploads are absent", () => {
    const { rerender } = render(<FeaturedStays rooms={[{ ...room, photo_urls: null }]} />);
    const main = () => screen.getByRole("button", { name: "Open Deluxe King photo gallery" }).querySelector("img");
    expect(main()?.src).toBe(new URL("/room-samples/deluxe-king-room.webp", document.baseURI).href);
    fireEvent.click(screen.getByRole("button", { name: "View photo 3 of Deluxe King" }));
    expect(main()?.src).toBe(new URL("/room-samples/deluxe-king-bathroom.webp", document.baseURI).href);
    rerender(<FeaturedStays rooms={[{ ...room, photo_urls: [photos[1], photos[0]] }]} />);
    expect(main()?.getAttribute("src")).toBe(photos[1]);
  });

  it("prefers remaining uploads then uses a disclosed local sample when every upload fails", () => {
    render(<FeaturedStays rooms={[{ ...room, photo_urls: photos.slice(0, 2) }]} />);
    fireEvent.error(screen.getByAltText("Deluxe King — room photo 1"));
    expect(screen.getByAltText("Deluxe King — room photo 1").getAttribute("src")).toBe(photos[1]);
    expect(screen.queryByRole("group", { name: "Deluxe King photos" })).toBeNull();
    fireEvent.error(screen.getByAltText("Deluxe King — room photo 1"));
    expect(screen.getByAltText<HTMLImageElement>("Illustrative hotel room").src).toBe(new URL("/room-samples/deluxe-king-room.webp", document.baseURI).href);
    expect(screen.getByText("Illustrative photo")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Choose Deluxe King type" })).toBeTruthy();
    expect(screen.queryByText("Room photos are currently unavailable.")).toBeNull();
  });

  it("keeps booking available even if every local image fails", () => {
    render(<FeaturedStays rooms={[{ ...room, name: "Garden Twin", photo_urls: [] }]} />);
    expect(screen.getByAltText<HTMLImageElement>("Illustrative hotel room").src).toContain("/room-samples/photo-1737517302831-e7b8a8eaa97c.webp");
    const failImage = () => {
      fireEvent.error(screen.getByAltText("Illustrative hotel room"));
      fireEvent.error(screen.getByAltText("Illustrative hotel room"));
    };
    for (let i = 0; i < 3; i++) failImage();
    expect(screen.getByText("Room photos are currently unavailable.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Choose Garden Twin type" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open Garden Twin photo gallery" })).toBeNull();
  });

  it("preserves the guest's dates and party size while browsing photos", () => {
    vi.setSystemTime(new Date("2027-01-10T04:00:00Z"));
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    render(<BookingIntentProvider><HeroBookingForm /><FeaturedStays rooms={[room]} /></BookingIntentProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Check in/ }));
    fireEvent.click(screen.getByRole("button", { name: "Tuesday, January 12, 2027" }));
    fireEvent.click(screen.getByRole("button", { name: "Thursday, January 14, 2027" }));
    fireEvent.click(screen.getByRole("button", { name: /Check out/ }));
    fireEvent.click(screen.getByRole("button", { name: "Friday, January 15, 2027" }));
    fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "View photo 2 of Deluxe King" }));
    const params = new URL(screen.getByRole("link", { name: "Choose Deluxe King type" }).getAttribute("href")!, "https://example.com").searchParams;
    expect(Object.fromEntries(params)).toEqual({ roomType: "Deluxe King", checkIn: "2027-01-12", checkOut: "2027-01-15", guests: "3" });
    expect(Object.fromEntries(new FormData(screen.getByRole<HTMLFormElement>("form", { name: "Check availability" })))).toEqual({ checkIn: "2027-01-12", checkOut: "2027-01-15", guests: "3" });
  });

  it("handles a single uploaded photo and missing optional facts without empty controls", () => {
    render(<FeaturedStays rooms={[{ ...room, amenities: null, size_sqm: null, photo_urls: [photos[0]] }]} />);
    expect(screen.queryByRole("group", { name: "Deluxe King photos" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Deluxe King highlights" })).toBeNull();
    expect(screen.getByText("1 king bed · Up to 2 guests")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Deluxe King photo gallery" })).toBeTruthy();
  });
});
