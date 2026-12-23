// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getSession } from "next-auth/react";
import { CHOOSE_DATES_EVENT } from "@/components/booking/availability-guide";
import { DEFAULT_OPERATIONAL_POLICY as policy } from "@/lib/hotel-policy";
import { resetPublicStayForTesting, savePublicStay } from "@/lib/public-stay";
import { BookingIntentProvider, HeroBookingForm } from "./booking-intent";
import { PublicHeader } from "./public-header";
import { StayTermsLine } from "./stay-terms-line";

vi.mock("next-auth/react", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: null }));
const stay = { checkIn: "2026-12-28", checkOut: "2026-12-30", guests: 2 };
type Props = Partial<Parameters<typeof PublicHeader>[0]>;
const header = (props: Props = {}) => <PublicHeader maxGuests={4} policy={policy} {...props} />;
const primary = () => within(screen.getByRole("navigation", { name: "Primary" }));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });

beforeEach(() => {
  resetPublicStayForTesting();
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-14T17:00:00Z")); // already Dec 15 in Manila
  vi.mocked(getSession).mockResolvedValue(null);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ nights: [] })));
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe("public header", () => {
  it("shows the same links on every page and marks the current one", () => {
    render(header({ page: "gallery" }));
    expect(primary().getAllByRole("link").map(link => link.textContent)).toEqual(["Rooms", "Amenities & dining", "Gallery", "Location", "FAQ", "Booking policy"]);
    expect(primary().getByRole("link", { name: "Gallery" }).getAttribute("aria-current")).toBe("page");
    expect(primary().getByRole("link", { name: "FAQ" }).getAttribute("href")).toBe("/#faq");
  });

  it("leaves out sections the hotel turned off", () => {
    render(header({ page: "home", hidden: ["gallery", "faq"] }));
    expect(primary().queryByRole("link", { name: "Gallery" })).toBeNull();
    expect(primary().queryByRole("link", { name: "FAQ" })).toBeNull();
    expect(primary().getByRole("link", { name: "Location" }).getAttribute("href")).toBe("#how-to-go");
  });

  it.each([
    { disabled: false, otpPending: false, label: "My account", href: "/account" },
    { disabled: true, otpPending: false, label: "Log in", href: "/login" },
    { disabled: false, otpPending: true, label: "Log in", href: "/login" },
  ])("shows $label for disabled=$disabled and otpPending=$otpPending", async ({ disabled, otpPending, label, href }) => {
    vi.mocked(getSession).mockResolvedValue({ expires: "2099-01-01T00:00:00.000Z", user: { id: "guest-id", role: "guest", disabled, otpPending } });
    await act(async () => { render(header()); });
    expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
  });

  it("waits for both dates, uses hotel time and respects room capacity", () => {
    render(header({ maxGuests: 3 }));
    fireEvent.click(button("Book your stay"));
    const submit = button(/See rooms for this stay/);
    expect(submit.disabled).toBe(true);
    expect(button("Monday, December 14, 2026").disabled).toBe(true);
    fireEvent.click(button("Thursday, December 31, 2026"));
    expect(submit.disabled).toBe(true);
    fireEvent.click(button("Friday, January 1, 2027"));
    expect(screen.getByRole("status").textContent).toContain("1 night, Dec 31 to Jan 1");
    fireEvent.click(button("Add a guest"));
    expect(button("Add a guest").disabled).toBe(true);
    expect(submit.form!.getAttribute("action")).toBe("/booking/search");
    expect(Object.fromEntries(new FormData(submit.form!))).toEqual({ checkIn: "2026-12-31", checkOut: "2027-01-01", guests: "3" });
  });

  it("keeps the saved stay in the header, the rooms link and the homepage form", () => {
    render(<BookingIntentProvider maxGuests={4}>{header({ page: "home" })}<HeroBookingForm /></BookingIntentProvider>);
    fireEvent.click(button("Book your stay"));
    const editor = within(screen.getByRole("dialog"));
    fireEvent.click(editor.getByRole("button", { name: "Monday, December 28, 2026" }));
    fireEvent.click(editor.getByRole("button", { name: "Wednesday, December 30, 2026" }));
    fireEvent.click(editor.getByRole("button", { name: "Save and stay on this page" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Change your stay: Dec 28 to 30, 2 guests")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See rooms" }).getAttribute("href")).toBe("/booking/search?checkIn=2026-12-28&checkOut=2026-12-30&guests=2");
    expect(Object.fromEntries(new FormData(screen.getByRole<HTMLFormElement>("form", { name: "Check availability" })))).toEqual({ checkIn: "2026-12-28", checkOut: "2026-12-30", guests: "2" });
    fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "4" } });
    expect(button("Change your stay: Dec 28 to 30, 4 guests")).toBeTruthy();
  });

  it("forgets the stay when the guest clears it", () => {
    savePublicStay(stay);
    render(header());
    fireEvent.click(button(/Change your stay/)); fireEvent.click(button("Clear my dates"));
    expect(button("Book your stay")).toBeTruthy();
    expect(sessionStorage.getItem("haven-stay")).toBeNull();
  });

  it("ignores a stored stay that is past or damaged", () => {
    for (const value of ["{", JSON.stringify({ ...stay, checkIn: "2026-12-01", checkOut: "2026-12-03" }), JSON.stringify({ ...stay, guests: "2" })]) {
      resetPublicStayForTesting(); sessionStorage.setItem("haven-stay", value);
      const view = render(header());
      expect(button("Book your stay")).toBeTruthy(); view.unmount();
    }
  });

  it("shows the stay of a rooms page, not an older saved one, and opens from its buttons", () => {
    savePublicStay({ ...stay, guests: 4 });
    render(header({ page: "rooms", stay: null, results: "/booking/rooms/Twin" }));
    expect(button("Book your stay")).toBeTruthy();
    act(() => { window.dispatchEvent(new CustomEvent(CHOOSE_DATES_EVENT)); });
    expect(button(/Show rooms and totals/).form!.getAttribute("action")).toBe("/booking/rooms/Twin");
    expect(screen.queryByRole("button", { name: "Save and stay on this page" })).toBeNull();
  });

  it("opens the editor for an older #book-form link", () => {
    window.history.replaceState(null, "", "/booking/search#book-form");
    render(header({ page: "rooms", stay: null }));
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole("dialog", { name: "Your stay" })).toBeTruthy();
    expect(location.hash).toBe("");
  });

  it("offers the menu, the stay and Front Desk in the drawer", () => {
    render(header({ page: "policy", phone: "+63 2 8555 0100", hours: "Open 24 hours" }));
    fireEvent.click(button("Open menu"));
    const menu = within(screen.getByRole("dialog", { name: "Menu" }));
    expect(menu.getByRole("link", { name: /Booking policy/ }).textContent).toContain("You are here");
    expect(menu.getByRole("link", { name: /Call Front Desk/ }).getAttribute("href")).toBe("tel:+63285550100");
    fireEvent.click(menu.getByRole("button", { name: /Book your stay/ }));
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Your stay" })).toBeTruthy();
  });

  it("answers the policy page with the exact terms for the chosen dates", () => {
    render(<StayTermsLine policy={policy} />);
    expect(screen.getByText(/Add your dates to see/)).toBeTruthy();
    act(() => { savePublicStay({ ...stay, checkIn: "2027-01-20", checkOut: "2027-01-22" }); });
    expect(screen.getByText(/Free cancellation until Jan 6, 2027/)).toBeTruthy();
  });
});

describe("homepage scrolling", () => {
  const positions: Record<string, number> = { stay: 1000, amenities: 2000, gallery: 3000, "how-to-go": 4000, faq: 6000 };
  beforeEach(() => {
    vi.stubGlobal("scrollY", 0); vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => window.setTimeout(() => run(0), 16));
    vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 7200 });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = (positions[this.id] ?? 0) - window.scrollY;
      return { top, bottom: top + 400, height: this.id in positions ? 400 : 0, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) };
    });
  });
  afterEach(() => { Reflect.deleteProperty(document.documentElement, "scrollHeight"); });
  const mount = () => render(<main>{header({ page: "home" })}{Object.keys(positions).map(id => <section key={id} id={id} />)}</main>);
  const scrollTo = (top: number) => act(() => { vi.stubGlobal("scrollY", top); fireEvent.scroll(window); vi.advanceTimersByTime(20); });

  it("marks the section in view, down and back up", () => {
    mount();
    for (const [top, name] of [[950, "Rooms"], [2300, "Amenities & dining"], [2950, "Gallery"], [5950, "FAQ"], [950, "Rooms"]] as const) {
      scrollTo(top);
      expect(primary().getAllByRole("link").filter(link => link.hasAttribute("aria-current")).map(link => link.textContent)).toEqual([name]);
    }
    scrollTo(0);
    expect(primary().getAllByRole("link").some(link => link.hasAttribute("aria-current"))).toBe(false);
  });

  it("starts the amenities panels from the top on a plain click only", () => {
    mount();
    document.getElementById("amenities")!.innerHTML = '<div class="hotel-amenities-layout"></div>';
    const pane = document.querySelector<HTMLElement>(".hotel-amenities-layout")!, link = primary().getByRole("link", { name: "Amenities & dining" });
    pane.scrollTop = 120; fireEvent.click(link, { ctrlKey: true }); expect(pane.scrollTop).toBe(120);
    fireEvent.click(link); expect(pane.scrollTop).toBe(0);
  });

  it.each([false, true])("returns to the top and restores focus (reduced motion: %s)", reduced => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: reduced }))); const scroll = vi.fn(); vi.stubGlobal("scrollTo", scroll);
    mount(); scrollTo(900); window.history.replaceState({ kept: true }, "", "/?guests=2#stay");
    fireEvent.click(button("Back to top"));
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: reduced ? "instant" : "smooth" });
    expect(location.hash).toBe(""); expect(location.search).toBe("?guests=2");
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Haven Hotel home" }));
  });
});
