// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import type { Role } from "@/lib/types";
import { guestSees, lostMornings, shortDay, type Offer } from "./breakfast-calendar";
import { BreakfastOffers } from "./breakfast-offers";

const today = analyticsDay(new Date()), day = (n: number) => shiftDate(today, n);
const offer = (id: string, room: string, status: Offer["status"], more: Partial<Offer> = {}): Offer => ({ id, room_type_id: room, status, mode: "optional", price_minor: 48000, first_day: day(-10), last_day: day(60), service_start: "06:30:00", service_end: "10:00:00", venue: "Harbor Café", ...more });
const rooms = [{ id: "twin", name: "Garden Twin", max_guests: 3, base_rate: 5800, photo_urls: [] }, { id: "king", name: "Deluxe King", max_guests: 2, base_rate: 6400, photo_urls: [] }];
let offers: Offer[], enabled = true, fail: (body: Record<string, unknown>) => string | undefined;

beforeEach(() => {
  enabled = true; fail = () => undefined;
  offers = [offer("a", "twin", "published"), offer("b", "king", "pending", { mode: "included", price_minor: 0, first_day: day(14) })];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return Response.json({ enabled, offers: enabled ? offers : [] });
    const body = JSON.parse(String(init.body)), error = fail(body);
    if (error) return Response.json({ error }, { status: 409 });
    if (body.action === "propose") { offers = [...offers, offer(`new-${body.roomTypeId}`, body.roomTypeId, "pending")]; return Response.json({ ok: true, id: `new-${body.roomTypeId}` }); }
    offers = offers.filter(o => o.id !== body.offerId);
    return Response.json({ ok: true });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const sent = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(String(init!.body)));
async function open(button: string, role: Role = "owner") {
  render(<BreakfastOffers role={role} rooms={rooms} />);
  fireEvent.click((await screen.findAllByRole("button", { name: new RegExp(button) }))[0]);
  return within(await screen.findByRole("dialog"));
}

describe("breakfast calendar", () => {
  it.each(["Change Garden Twin", "Review Deluxe King"])("keeps the selected later week in %s", async name => {
    render(<BreakfastOffers role="owner" rooms={rooms} />);
    fireEvent.click(await screen.findByRole("button", { name: "Later four weeks" }));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "4" } });
    fireEvent.click(screen.getAllByRole("button", { name })[0]);
    const modal = await screen.findByRole("dialog");
    expect(modal.textContent).toContain(shortDay(day(32)) + " to " + shortDay(day(34)));
    expect(sent()).toEqual([]);
  });

  it("publishes a change by proposing it and then deciding that same proposal", async () => {
    const dialog = await open("Change\\s*Garden Twin");
    fireEvent.change(dialog.getByLabelText(/Price for each guest/), { target: { value: "520.50" } });
    fireEvent.click(dialog.getByRole("button", { name: "Publish now" }));
    await screen.findByText(/Published for Garden Twin/);
    expect(sent()).toEqual([{ action: "propose", roomTypeId: "twin", offer: { mode: "optional", priceMinor: 52050, firstDay: day(1), lastDay: day(60), start: "06:30", end: "10:00", venue: "Harbor Café" } }, { action: "decide", offerId: "new-twin", publish: true }]);
  });

  it("says what was kept when publishing fails after the proposal was saved", async () => {
    fail = body => body.action === "decide" ? "Could not save the breakfast offer. Refresh and try again." : undefined;
    const dialog = await open("Change\\s*Garden Twin");
    fireEvent.click(dialog.getByRole("button", { name: "Publish now" }));
    expect((await screen.findByText(/Saved for review for Garden Twin/)).textContent).toContain("The rest was not saved");
  });

  it("lets a Manager propose but never publish or decline", async () => {
    const dialog = await open("Review\\s*Deluxe King", "manager");
    expect(dialog.queryByRole("button", { name: /Publish|Decline|Fix/ })).toBeNull();
    cleanup();
    const editor = await open("Change\\s*Garden Twin", "manager");
    expect(editor.queryByRole("button", { name: "Publish now" })).toBeNull();
    fireEvent.click(editor.getByRole("button", { name: "Save for review" }));
    await screen.findByText(/Saved for review for Garden Twin/);
    expect(sent().map(body => body.action)).toEqual(["propose"]);
  });

  it("keeps the review open with the reason when a decision is refused", async () => {
    fail = () => "Could not save the breakfast offer. Refresh and try again.";
    const dialog = await open("Review\\s*Deluxe King");
    fireEvent.click(dialog.getByRole("button", { name: "Publish offer" }));
    expect((await dialog.findByRole("alert")).textContent).toContain("Could not save the breakfast offer");
  });

  it("does not send an offer with a missing price", async () => {
    const dialog = await open("Change\\s*Garden Twin");
    fireEvent.change(dialog.getByLabelText(/Price for each guest/), { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Publish now" }));
    expect(dialog.getByRole("alert").textContent).toContain("Enter a price");
    expect(sent()).toEqual([]);
  });

  it("says when breakfast booking is turned off", async () => {
    enabled = false;
    render(<BreakfastOffers role="owner" rooms={rooms} />);
    await waitFor(() => expect(screen.getByText(/turned off/)).toBeTruthy());
  });
});

it("offers breakfast only when every morning is covered, as the booking page does", () => {
  const live = offer("a", "twin", "published", { first_day: "2026-12-24", last_day: "2026-12-26" }), stay = { checkIn: 0, nights: 2, guests: 2 };
  expect(guestSees(live, "2026-12-24", stay)).toEqual({ offered: true, total: 1920 });
  expect(guestSees(live, "2026-12-25", stay)).toEqual({ offered: false, why: "Ends Dec 26" });
  expect(guestSees(live, "2026-12-22", stay)).toEqual({ offered: false, why: "Starts Dec 24" });
});

it("counts the mornings a new offer would leave empty", () => {
  const live = offer("a", "twin", "published", { first_day: "2026-12-01", last_day: "2026-12-31" });
  expect(lostMornings(live, { ...live, first_day: "2026-12-28" }, "2026-12-23")).toEqual({ count: 4, from: "2026-12-24", to: "2026-12-27", kind: "gap" });
  expect(lostMornings(live, { ...live, last_day: "2026-12-29" }, "2026-12-23")).toMatchObject({ count: 2, kind: "shorter" });
  expect(lostMornings(live, { ...live, mode: "off" }, "2026-12-23")).toMatchObject({ kind: "off" });
  expect(lostMornings(undefined, live, "2026-12-23")).toBeNull();
});
