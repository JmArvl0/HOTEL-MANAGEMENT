// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import { hotelGalleryPhotos } from "@/lib/website-gallery";
import { HotelGalleryCarousel, HotelGalleryGrid } from "./hotel-gallery";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const photos = hotelGalleryPhotos(DEFAULT_WEBSITE_CONTENT, []);
const filters = () => within(screen.getByRole("group", { name: "Photo categories" }));

describe("hotel shutters gallery", () => {
  it("expands a shutter before opening cinema and keeps the category filters in the collection", () => {
    render(<HotelGalleryCarousel photos={photos} />);
    const panels = within(screen.getByRole("group", { name: "Choose a photo" }));
    expect(panels.getAllByRole("button")).toHaveLength(5);
    expect(panels.getByRole("button", { name: "View The lobby fullscreen" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(panels.getByRole("button", { name: "Show Deluxe King Room" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(panels.getByRole("button", { name: "View Deluxe King Room fullscreen" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All 9 photos" }));
    fireEvent.click(filters().getByRole("button", { name: "Rooms" }));
    expect(within(screen.getByRole("list", { name: "Rooms collection" })).getAllByRole("button")).toHaveLength(1);
  });
  it("wraps the five-panel window and supports keyboard selection across the entire gallery", () => {
    render(<HotelGalleryCarousel photos={photos} />);
    const carousel = screen.getByRole("region", { name: "Hotel photos" });
    fireEvent.keyDown(carousel, { key: "Home" });
    fireEvent.click(screen.getByRole("button", { name: "Previous gallery photo" }));
    expect(screen.getByRole("status").textContent).toContain("The garden courtyard. Photo 9 of 9");
    fireEvent.keyDown(carousel, { key: "ArrowRight" });
    expect(screen.getByRole("status").textContent).toContain("The courtyard pool. Photo 1 of 9");
    fireEvent.keyDown(carousel, { key: "End" });
    expect(screen.getByRole("button", { name: "View The garden courtyard fullscreen" })).toBeTruthy();
  });
  it("opens the entire collection from the selected photo, traps focus and restores it on Escape", async () => {
    render(<HotelGalleryCarousel photos={photos} />);
    const trigger = screen.getByRole("button", { name: "View The lobby fullscreen" });
    trigger.focus(); fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Haven photo gallery" });
    const close = within(dialog).getByRole("button", { name: "Close gallery" });
    expect(document.activeElement).toBe(close);
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(within(dialog).getByRole("heading").textContent).toBe("The Haven Table");
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Next fullscreen photo" }));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "View The Haven Table fullscreen" }));
      expect(document.body.style.overflow).toBe("");
    });
  });
  it("keeps short uploaded galleries in order with no repeated panels or unavailable category", () => {
    render(<HotelGalleryCarousel photos={[photos[1]]} />);
    expect(screen.getByRole("button", { name: "View Deluxe King Room fullscreen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next gallery photo" })).toBeNull();
    expect(screen.getByRole("group", { name: "Choose a photo" }).children).toHaveLength(1);
  });
  it("switches photos via the cinema reel and offers the uncropped original", () => {
    render(<HotelGalleryCarousel photos={photos} />);
    fireEvent.click(screen.getByRole("button", { name: "View The lobby fullscreen" }));
    const viewer = within(screen.getByRole("dialog"));
    const reel = within(viewer.getByRole("group", { name: "Choose a fullscreen photo" }));
    expect(reel.getAllByRole("button")).toHaveLength(5);
    fireEvent.click(reel.getByRole("button", { name: "Show Haven at dusk" }));
    expect(viewer.getByRole("heading").textContent).toBe("Haven at dusk");
    fireEvent.click(viewer.getByRole("button", { name: "Fit photo" }));
    expect(viewer.getByRole("button", { name: "Fill screen" }).getAttribute("aria-pressed")).toBe("true");
    expect(viewer.getByText(photos[4].caption)).toBeTruthy();
  });
  it("renders an empty CMS gallery without resurrecting demo images", () => {
    render(<HotelGalleryCarousel photos={[]} />);
    expect(screen.getByRole("heading", { name: "Property photos are being updated." })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^All \d+ photos?$/ })).toBeNull();
  });
  it("shows a recoverable image failure in the fullscreen viewer", () => {
    render(<HotelGalleryCarousel photos={photos} />);
    fireEvent.click(screen.getByRole("button", { name: "View The lobby fullscreen" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.error(within(dialog).getByRole("img"));
    expect(within(dialog).getByText("This photo couldn’t be loaded.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(within(dialog).getByRole("img")).toBeTruthy();
  });
  it("keeps the private editor preview in its own surface", () => {
    render(<HotelGalleryCarousel photos={photos} preview />);
    fireEvent.click(screen.getByRole("button", { name: "Show The lobby" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /^All \d+ photos?$/ })).toBeNull();
  });
});

describe("full hotel gallery collection", () => {
  it("opens all photos on the homepage and returns focus when closed", () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    render(<HotelGalleryCarousel photos={photos} />);
    const trigger = screen.getByRole("button", { name: "All 9 photos" });
    fireEvent.click(trigger);
    const dialog = within(screen.getByRole("dialog", { name: "Inside Haven" }));
    const close = dialog.getByRole("button", { name: "Close gallery" });
    expect(document.activeElement).toBe(close);
    expect(within(dialog.getByRole("list", { name: "All Photos collection" })).getAllByRole("button")).toHaveLength(photos.length);
    fireEvent.click(close);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it("shows the complete ordered collection together before a photo is opened", () => {
    render(<HotelGalleryGrid photos={photos} />);
    const grid = screen.getByRole("list", { name: "All Photos collection" });
    expect(within(grid).getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual(photos.map(photo => `View ${photo.label} fullscreen`));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to hotel" }).getAttribute("href")).toBe("/#gallery");
    fireEvent.click(filters().getByRole("button", { name: "Rooms" }));
    expect(screen.getByRole("status").textContent).toBe("1 photo · Rooms");
    expect(within(screen.getByRole("list", { name: "Rooms collection" })).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(filters().getByRole("button", { name: "All Photos" }));
    expect(within(screen.getByRole("list", { name: "All Photos collection" })).getAllByRole("button")).toHaveLength(photos.length);
  });
  it("enlarges the chosen photo and returns keyboard focus to its grid tile", async () => {
    render(<HotelGalleryGrid photos={photos} />);
    const tile = screen.getByRole("button", { name: "View Deluxe King Room fullscreen" });
    tile.focus(); fireEvent.click(tile);
    expect(within(screen.getByRole("dialog")).getByRole("heading").textContent).toBe("Deluxe King Room");
    fireEvent.keyDown(document, { key: "Escape" });
    // The lightbox closes after its exit animation and restores focus and scrolling as it
    // unmounts; wait for all three so a slow runner cannot check focus too early.
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(tile);
      expect(document.body.style.overflow).toBe("");
    }, { timeout: 3000 });
  });
  it("keeps edited and empty collections truthful and recovers a missing category", () => {
    const { rerender } = render(<HotelGalleryGrid photos={[photos[1]]} />);
    fireEvent.click(filters().getByRole("button", { name: "Dining" }));
    expect(screen.getByRole("heading", { name: "Dining photos are being updated." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Browse all photos" }));
    expect(screen.getByRole("button", { name: "View Deluxe King Room fullscreen" })).toBeTruthy();
    rerender(<HotelGalleryGrid photos={[]} />);
    expect(screen.getByRole("heading", { name: "Property photos are being updated." })).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });
});
