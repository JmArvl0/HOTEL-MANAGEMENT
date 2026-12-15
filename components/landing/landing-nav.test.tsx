// @vitest-environment jsdom
// Navigation behavior: drawer accessibility, real scroll events, active-link
// geometry, cross-page links and the motion-aware return-to-top action.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getSession } from "next-auth/react";
import { LandingNav } from "./landing-nav";
import { BookingIntentProvider, HeroBookingForm } from "./booking-intent";

vi.mock("next-auth/react", () => ({ getSession: vi.fn() }));
beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue(null);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

// scope to the primary nav: the open drawer also exposes "Close menu" buttons
function menuButton() {
  return within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /menu$/i });
}

function drawer() {
  const el = document.getElementById("landing-drawer");
  expect(el).toBeTruthy();
  return el as HTMLElement;
}

describe("LandingNav", () => {
  it.each(["Edit stay", "Add dates"] as const)("reopens the stay editor with %s from search", action => {
    render(<><LandingNav active="Rooms" bookingHref="#book-form" rootLinks stayAction={action} />
      <details data-stay-editor><summary>Stay</summary><button className="stay-calendar-toggle">Choose stay dates</button></details></>);
    const editor = document.querySelector("details")!;
    editor.scrollIntoView = vi.fn();
    const link = screen.getByRole("link", { name: action });
    expect(link.getAttribute("href")).toBe("#book-form");
    fireEvent.click(link);
    expect(editor.open).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Choose stay dates" }));
    editor.open = false;
    fireEvent.click(link);
    expect(editor.open).toBe(true);
  });

  it("uses the compact homepage wordmark and one destination for amenities and dining", () => {
    render(<LandingNav overHero identity={{ name: "Haven Hotel & Residences", shortName: "HAVEN", district: "Ermita", city: "Manila" }} />);
    const primary = within(screen.getByRole("navigation", { name: "Primary" }));
    expect(primary.getByRole("link", { name: "Haven Hotel & Residences home" }).textContent).toBe("Hotel & Residences");
    expect(primary.queryByText("Ermita, Manila")).toBeNull();
    expect(primary.getByRole("link", { name: "Location" }).getAttribute("href")).toBe("#how-to-go");
    expect(primary.getByRole("link", { name: "Amenities & dining" }).getAttribute("href")).toBe("#amenities");
    expect(primary.queryByRole("link", { name: "Dining" })).toBeNull();
    expect(menuButton().textContent).toBe("Menu");
  });

  it("keeps the full brand and booking action on secondary pages", () => {
    render(<LandingNav rootLinks />);
    const primary = within(screen.getByRole("navigation", { name: "Primary" }));
    expect(primary.getByText("HAVEN")).toBeTruthy();
    expect(primary.getByRole("link", { name: "Check availability" }).getAttribute("href")).toBe("/#book");
  });

  it("puts Book your stay in the homepage header and keeps Log in in the drawer", () => {
    render(<LandingNav overHero />);
    const primary = within(screen.getByRole("navigation", { name: "Primary" }));
    expect(primary.queryByRole("link", { name: "Log in" })).toBeNull();
    expect(primary.getByRole("button", { name: "Book your stay" }).getAttribute("aria-haspopup")).toBe("dialog");
    expect(primary.queryByRole("link", { name: "Check availability" })).toBeNull();
    fireEvent.click(menuButton());
    const menu = within(screen.getByRole("dialog", { name: "Navigation menu" }));
    expect(menu.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login");
    expect(menu.getByRole("link", { name: "Check availability" }).getAttribute("href")).toBe("#book");
  });

  it.each([
    { disabled: false, otpPending: false, label: "My account", href: "/account" },
    { disabled: true, otpPending: false, label: "Log in", href: "/login" },
    { disabled: false, otpPending: true, label: "Log in", href: "/login" },
  ])("shows $label for a session with disabled=$disabled and otpPending=$otpPending", async ({ disabled, otpPending, label, href }) => {
    vi.mocked(getSession).mockResolvedValue({
      expires: "2099-01-01T00:00:00.000Z",
      user: { id: "guest-id", role: "guest", disabled, otpPending },
    });
    await act(async () => { render(<LandingNav overHero />); });
    const primary = within(screen.getByRole("navigation", { name: "Primary" }));
    expect(primary.getByRole("button", { name: "Book your stay" })).toBeTruthy();
    fireEvent.click(menuButton());
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: label }).getAttribute("href")).toBe(href);
  });

  it("waits for both dates, uses hotel time and respects room capacity", () => {
    vi.setSystemTime(new Date("2026-12-14T17:00:00Z"));
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    render(<BookingIntentProvider maxGuests={3}><LandingNav overHero /></BookingIntentProvider>);
    const trigger = screen.getByRole("button", { name: "Book your stay" });
    trigger.focus();
    fireEvent.click(trigger);
    const modal = screen.getByRole("dialog", { name: "Plan your stay" });
    const planner = within(modal);
    const button = (name: string) => planner.getByRole<HTMLButtonElement>("button", { name });
    expect(planner.getAllByText("Select date")).toHaveLength(2);
    expect(modal.querySelector(".stay-calendar-grid [aria-pressed=true]")).toBeNull();
    expect(button("Check availability").disabled).toBe(true);
    expect(button("Monday, December 14, 2026").disabled).toBe(true);
    fireEvent.click(button("Wednesday, December 16, 2026"));
    expect(planner.getByText("Select date")).toBeTruthy();
    expect(button("Check availability").disabled).toBe(true);
    fireEvent.click(button("Friday, December 18, 2026"));
    expect(button("Check availability").disabled).toBe(false);
    expect(planner.getByRole("status").textContent).toBe("2 nights · 2 guests");
    expect(button("Wednesday, December 16, 2026").getAttribute("aria-pressed")).toBe("true");
    expect(button("Thursday, December 17, 2026").classList.contains("in-range")).toBe(true);
    expect(button("Friday, December 18, 2026").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("Thursday, December 31, 2026"));
    expect(button("Check availability").disabled).toBe(true);
    expect(planner.getByText("January 2027")).toBeTruthy();
    fireEvent.click(button("Friday, January 1, 2027"));
    fireEvent.click(button("Remove a guest"));
    expect(button("Remove a guest").disabled).toBe(true);
    expect(planner.getByRole("status").textContent).toBe("1 night · 1 guest");
    fireEvent.click(button("Add a guest"));
    fireEvent.click(button("Add a guest"));
    expect(button("Add a guest").disabled).toBe(true);
    const form = button("Check availability").form!;
    expect(form.getAttribute("action")).toBe("/booking/search");
    expect(Object.fromEntries(new FormData(form))).toEqual({ checkIn: "2026-12-31", checkOut: "2027-01-01", guests: "3" });
    fireEvent(modal, new Event("close"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("uses the hero dates and guest count when opening the top planner", () => {
    vi.setSystemTime(new Date("2026-12-15T04:00:00Z"));
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    render(<BookingIntentProvider maxGuests={4}><LandingNav overHero /><HeroBookingForm /></BookingIntentProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Check in/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sunday, December 20, 2026" }));
    fireEvent.click(screen.getByRole("button", { name: "Wednesday, December 23, 2026" }));
    fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Book your stay" }));
    const modal = within(screen.getByRole("dialog", { name: "Plan your stay" }));
    expect(modal.getByRole("status").textContent).toBe("3 nights · 4 guests");
    expect(modal.getByText("Dec 20, 2026")).toBeTruthy();
    expect(modal.getByText("Dec 23, 2026")).toBeTruthy();
  });

  it("shows the drawer closed by default", () => {
    render(<LandingNav />);
    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    expect(drawer().style.display).toBe("none");
  });

  it("toggles aria-expanded and shows the drawer on menu click", () => {
    render(<LandingNav />);
    fireEvent.click(menuButton());
    const button = menuButton(); // label flips to "Close menu" when open
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(drawer().getAttribute("aria-hidden")).toBe("false");
    expect(drawer().style.display).toBe("block");
    expect(screen.getByRole("dialog", { name: "Navigation menu" })).toBeTruthy();
    // closing via the menu button again hides it
    fireEvent.click(button);
    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    expect(drawer().style.display).toBe("none");
  });

  it("closes the drawer on Escape", () => {
    render(<LandingNav />);
    fireEvent.click(menuButton());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    expect(drawer().style.display).toBe("none");
  });

  it("closes the drawer when a drawer link is clicked", () => {
    render(<LandingNav />);
    fireEvent.click(menuButton());
    const link = screen.getByRole("dialog", { name: "Navigation menu" }).querySelector("a");
    expect(link).toBeTruthy();
    fireEvent.click(link as Element);
    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    expect(drawer().style.display).toBe("none");
  });
});

describe("scroll-aware public navigation", () => {
  const positions: Record<string, number> = { book: 500, stay: 1000, amenities: 2000, dining: 2400, gallery: 3000, "how-to-go": 4000, contact: 5000, faq: 6000 };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("scrollY", 0);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 16));
    vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 7200 });
    // jsdom has no layout; supply section geometry while exercising the real events and DOM.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = (positions[this.id] ?? 0) - window.scrollY;
      return { top, bottom: top + 400, height: this.id in positions ? 400 : 0, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) };
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Reflect.deleteProperty(document.documentElement, "scrollHeight");
    window.history.replaceState(null, "", "/");
  });

  function mount(props: Parameters<typeof LandingNav>[0] = {}) {
    const view = render(<main><LandingNav overHero {...props} />{Object.keys(positions).map(id => <section key={id} id={id} />)}</main>);
    Object.defineProperty(screen.getByRole("navigation", { name: "Primary" }), "offsetHeight", { value: 88 });
    return view;
  }

  function scrollTo(top: number) {
    act(() => {
      vi.stubGlobal("scrollY", top);
      fireEvent.scroll(window);
      vi.advanceTimersByTime(20);
    });
  }

  function primaryLink(name: string) {
    return within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", { name });
  }

  it("returns the bounded amenities content to its beginning through desktop and drawer links", () => {
    mount();
    const amenities = document.getElementById("amenities")!;
    amenities.innerHTML = '<div class="hotel-amenities-layout"><div class="hotel-amenities-facilities"></div><article class="hotel-dining"></article></div>';
    const panes = [...amenities.querySelectorAll<HTMLElement>("div, article")];
    panes.forEach(pane => { pane.scrollTop = 120; });
    fireEvent.click(primaryLink("Amenities & dining"), { ctrlKey: true });
    expect(panes.every(pane => pane.scrollTop === 120)).toBe(true);
    fireEvent.click(primaryLink("Amenities & dining"));
    expect(panes.every(pane => pane.scrollTop === 0)).toBe(true);
    panes.forEach(pane => { pane.scrollTop = 80; });
    fireEvent.click(menuButton());
    fireEvent.click(within(screen.getByRole("dialog", { name: "Navigation menu" })).getByRole("link", { name: "Amenities & dining" }));
    expect(panes.every(pane => pane.scrollTop === 0)).toBe(true);
    expect(drawer().style.display).toBe("none");
  });

  it("keeps Amenities current when its nested dining card shares the frame", () => {
    mount();
    const amenities = document.getElementById("amenities")!;
    amenities.className = "hotel-amenities-section";
    amenities.append(document.getElementById("dining")!);
    window.history.replaceState(null, "", "/#amenities");
    scrollTo(2300);
    expect(primaryLink("Amenities & dining").getAttribute("aria-current")).toBe("location");
    act(() => {
      window.history.replaceState(null, "", "/#dining");
      fireEvent(window, new HashChangeEvent("hashchange"));
      vi.advanceTimersByTime(20);
    });
    expect(primaryLink("Amenities & dining").getAttribute("aria-current")).toBe("location");
  });

  it("tracks manual scrolling down and back up without changing the URL hash", () => {
    window.history.replaceState(null, "", "/#gallery");
    mount();
    expect(primaryLink("Gallery").hasAttribute("aria-current")).toBe(false);
    scrollTo(900);
    expect(primaryLink("Rooms").getAttribute("aria-current")).toBe("location");
    scrollTo(2300);
    expect(primaryLink("Amenities & dining").getAttribute("aria-current")).toBe("location");
    scrollTo(2900);
    expect(primaryLink("Gallery").getAttribute("aria-current")).toBe("location");
    expect(primaryLink("Rooms").hasAttribute("aria-current")).toBe(false);
    scrollTo(900);
    expect(primaryLink("Rooms").getAttribute("aria-current")).toBe("location");
    scrollTo(0);
    expect(primaryLink("Rooms").hasAttribute("aria-current")).toBe(false);
    expect(window.location.hash).toBe("#gallery");
  });

  it("moves one underline to the current link and remeasures on resize", () => {
    const { container } = mount();
    const rooms = primaryLink("Rooms");
    const gallery = primaryLink("Gallery");
    Object.defineProperties(rooms, { offsetLeft: { value: 10 }, offsetWidth: { value: 54 } });
    Object.defineProperties(gallery, { offsetLeft: { configurable: true, value: 240 }, offsetWidth: { value: 70 } });
    scrollTo(900);
    const line = container.querySelector<HTMLElement>(".landing-nav-indicator")!;
    expect(line.style.transform).toBe("translateX(10px) scaleX(54)");
    scrollTo(2900);
    expect(line.style.transform).toBe("translateX(240px) scaleX(70)");
    Object.defineProperty(gallery, "offsetLeft", { value: 280 });
    fireEvent.resize(window);
    expect(line.style.transform).toBe("translateX(280px) scaleX(70)");
  });

  it("shows FAQ on desktop and keeps the drawer's current location in sync", () => {
    mount();
    scrollTo(5900);
    expect(primaryLink("FAQ").getAttribute("aria-current")).toBe("location");
    fireEvent.click(menuButton());
    const faq = within(screen.getByRole("dialog")).getByRole("link", { name: "FAQ" });
    expect(faq.getAttribute("aria-current")).toBe("location");
    expect(screen.queryByRole("button", { name: "Back to top" })).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Back to top" })).toBeTruthy();
  });

  it("excludes disabled sections and the demo's duplicate Contact destination", () => {
    mount({ visibleSections: { gallery: false, amenities: false, faq: false }, contact: { isDemo: true, phone: "", frontDeskHours: "" } });
    for (const label of ["Gallery", "Amenities & dining", "FAQ", "Contact"]) {
      expect(within(screen.getByRole("navigation", { name: "Primary" })).queryByRole("link", { name: label })).toBeNull();
    }
    scrollTo(5900);
    expect(primaryLink("Location").getAttribute("aria-current")).toBe("location");
  });

  it("keeps a secondary page's active link while scrolling", () => {
    mount({ active: "Rooms", rootLinks: true });
    scrollTo(5900);
    expect(primaryLink("Rooms").getAttribute("aria-current")).toBe("page");
    expect(primaryLink("FAQ").hasAttribute("aria-current")).toBe(false);
    expect(primaryLink("Gallery").getAttribute("href")).toBe("/#gallery");
  });

  it.each([false, true])("returns to the top, clears the old anchor and restores focus (reduced motion: %s)", reducedMotion => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: reducedMotion })));
    const scroll = vi.fn();
    vi.stubGlobal("scrollTo", scroll);
    mount();
    expect(screen.queryByRole("button", { name: "Back to top" })).toBeNull();
    scrollTo(900);
    window.history.replaceState({ retained: true }, "", "/?guests=2#stay");
    fireEvent.click(screen.getByRole("button", { name: "Back to top" }));
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: reducedMotion ? "instant" : "smooth" });
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?guests=2");
    expect(window.history.state).toEqual({ retained: true });
    expect(document.activeElement).toBe(primaryLink("Haven Hotel home"));
    scrollTo(0);
    expect(screen.queryByRole("button", { name: "Back to top" })).toBeNull();
  });
});
