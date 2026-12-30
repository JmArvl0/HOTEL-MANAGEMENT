// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ConciergeDesk } from "@/lib/concierge-guide";
import ConciergeFloat from "./concierge-float";
import { describe as describeTicket, laterThan, quantityIn, type Ticket } from "./concierge-ticket";

const desk: ConciergeDesk = {
  name: "Mia", today: "2026-12-23", timeZone: "Asia/Manila", stay: { id: "HVN-2841", room: "305", type: "Deluxe King", status: "checked_in", checkIn: "2026-12-22", checkOut: "2026-12-25", checkInTime: "15:00", checkOutTime: "11:00", night: 2, nights: 3, ready: true },
  breakfast: null, services: ["extra_towels", "housekeeping", "maintenance", "late_check_out", "general", "stay_extension"].map(value => ({ value, label: value === "extra_towels" ? "Extra towels" : value })), requests: [], contact: { phone: "+63 2 8555 0100", email: "desk@haven.example", hours: "Open 24 hours", demo: false },
};
let current = desk, answer: () => Response, submit: () => Response;
beforeEach(() => {
  current = desk; answer = () => Response.json({ data: { replyText: "Check-out is at **11:00 AM**." } }); submit = () => Response.json({ data: [{ id: "r1", status: "open" }] }, { status: 201 });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => init?.method !== "POST" ? Response.json({ data: current }) : url.endsWith("/concierge") ? answer() : submit()));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const posts = (part: string) => vi.mocked(fetch).mock.calls.filter(([url, init]) => init?.method === "POST" && String(url).includes(part)).map(([, init]) => JSON.parse(String(init!.body)));
function tap(name: string | RegExp) { fireEvent.click(screen.getByRole("button", { name })); }
async function open() { render(<div className="customer-shell"><ConciergeFloat /></div>); fireEvent.click(screen.getByRole("button", { name: "Open concierge" })); await screen.findByText("Today"); }
const ask = (text: string) => { fireEvent.change(screen.getByLabelText("Ask the concierge"), { target: { value: text } }); fireEvent.click(screen.getByRole("button", { name: "Send" })); };

describe("guest concierge", () => {
  it("opens on the guest's own stay, and Escape returns to its button", async () => {
    await open();
    expect(screen.getByRole("button", { name: /Dec 25 Check-out By 11 AM/ })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Ask the concierge"));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open concierge" }));
  });

  it("restores the mobile navigation and launcher when the full-screen sheet closes", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("680px") }));
    render(<div className="customer-shell"><button className="customer-mobile-menu">Menu</button><main className="customer-main"><ConciergeFloat /></main></div>);
    const button = screen.getByRole("button", { name: "Open concierge" });
    const menu = screen.getByRole("button", { name: "Menu" }), main = screen.getByRole("main");
    fireEvent.click(button);
    await screen.findByText("Today");
    expect(menu.inert && main.inert).toBe(true);
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(menu.inert || main.inert).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it("keeps the conversation when it is closed and opened again", async () => {
    await open(); ask("What time is check-out?");
    await screen.findByText("AI answer");
    expect(posts("/concierge")[0].history).toEqual([{ role: "user", text: "What time is check-out?" }]);
    fireEvent.click(screen.getAllByRole("button", { name: "Close concierge" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Open concierge" }));
    expect(screen.getByText("AI answer")).toBeTruthy();
  });

  it("sends a request only when the guest presses Send, with what they chose", async () => {
    await open();
    tap("Services"); tap("Extra towels");
    expect(posts("/requests")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "One more" }));
    tap("Review request"); tap("Send request");
    expect(await screen.findByRole("dialog", { name: "Request sent" })).toBeTruthy();
    expect(posts("/requests")).toEqual([{ reservationId: "HVN-2841", requestTypes: ["extra_towels"], description: "3 extra towels. As soon as possible", idempotencyKey: expect.any(String) }]);
  });

  it("retries a failed request with the same key, and uses a new key once it is edited", async () => {
    submit = () => Response.json({ error: "Unable to submit your request." }, { status: 409 });
    await open();
    tap("Services"); tap("Extra towels");
    tap("Review request"); tap("Send request");
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(posts("/requests")).toHaveLength(2));
    await screen.findByRole("button", { name: "Try again" }); tap("Edit"); tap("One more");
    tap("Review request"); tap("Send request");
    await waitFor(() => expect(posts("/requests")).toHaveLength(3));
    const [first, second, third] = posts("/requests").map(body => body.idempotencyKey);
    expect(second).toBe(first); expect(third).not.toBe(first);
  });

  it("turns an AI draft into cards for the types the hotel offers", async () => {
    answer = () => Response.json({ data: { replyText: "Here are your requests.", actionDraft: { reservationId: "HVN-2841", requestTypes: ["extra_towels", "stay_extension", "spa"], description: "towels" } } });
    await open(); ask("2 bath towels please");
    expect(await screen.findByRole("button", { name: /2 extra towels/ })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Review draft/ })).toHaveLength(2);
    expect(screen.queryByText("spa")).toBeNull();
    expect(posts("/requests")).toEqual([]);
    tap(/Extend my stay Review draft/);
    const date = screen.getByLabelText("Requested new check-out");
    expect(date.getAttribute("min")).toBe("2026-12-26");
    fireEvent.change(date, { target: { value: "2026-12-27" } });
    tap("Review request"); tap("Send request");
    await screen.findByRole("dialog", { name: "Request sent" });
    expect(posts("/requests")[0].requestedCheckOut).toBe("2026-12-27");
  });

  it("asks what is broken before sending a repair", async () => {
    await open();
    tap("Services"); tap("Something to fix"); tap("Review request");
    expect(screen.getByRole("alert").textContent).toContain("Add a few words");
    expect(posts("/requests")).toEqual([]);
  });

  it("offers a person when the AI is unavailable", async () => {
    answer = () => Response.json({ data: null, message: "AI assistance is temporarily unavailable." });
    await open(); ask("Is the pool open?");
    await screen.findByText("AI assistance is temporarily unavailable.");
    tap("Contact Front Desk");
    expect(screen.getByRole("link", { name: /Call/ }).getAttribute("href")).toBe("tel:+63285550100");
  });

  it("offers no requests before a booking is confirmed", async () => {
    current = { ...desk, services: [], stay: { ...desk.stay!, status: "pending", ready: false, room: null, night: 0 } };
    render(<div className="customer-shell"><ConciergeFloat /></div>); fireEvent.click(screen.getByRole("button", { name: "Open concierge" }));
    await screen.findByText("Awaiting confirmation");
    expect(screen.queryByRole("button", { name: /Extra towels|Late check-out/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Places nearby/ })).toBeTruthy();
  });

  it("opens the dated pass, request history and ride form scoped to the same stay", async () => {
    current = { ...desk, breakfast: { venue: "Garden", hours: "6:00 AM to 10:00 AM", guests: 2, remaining: 1,
      date: desk.today, href: "/my-reservations/HVN-2841/breakfast?date=2026-12-23" } };
    await open(); tap(/Breakfast/);
    expect(screen.getByRole("link", { name: "Show breakfast pass" }).getAttribute("href")).toBe(current.breakfast?.href);
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Breakfast" }), { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "HAVEN concierge" })).toBeTruthy();
    tap("Rides");
    expect(screen.getByRole("link", { name: "Arrange a ride" }).getAttribute("href")).toBe("/account/transportation?reservation=HVN-2841&arrange=1");
    tap("Close dialog"); tap("Requests");
    expect(screen.getByRole("link", { name: "Request history" }).getAttribute("href")).toBe("/account/requests?reservation=HVN-2841");
  });

  it("cannot send a draft for a different stay", async () => {
    answer = () => Response.json({ data: { replyText: "Here", actionDraft: { reservationId: "other", requestTypes: ["extra_towels"] } } });
    await open(); ask("2 towels please");
    await screen.findByText(/Your stay changed/);
    expect(screen.queryByText(/Review draft/)).toBeNull();
    expect(posts("/requests")).toEqual([]);
  });

  it("withdraws an open request with its current version", async () => {
    current = { ...desk, requests: [{ id: "r9", version: 4, type: "housekeeping", text: "Housekeeping request: Around 3:00 PM", status: "open", canWithdraw: true, at: "2026-12-23T05:00:00Z" }] };
    await open();
    tap(/Room cleaning Awaiting review/); tap("Withdraw request");
    expect(posts("/r9/withdraw")).toEqual([]); tap("Withdraw");
    await waitFor(() => expect(posts("/r9/withdraw")).toEqual([{ version: 4 }]));
  });
});

it("writes the request the way the team needs it", () => {
  const ticket: Ticket = { id: "1", type: "extra_towels", quantity: 2, when: { kind: "hour" }, note: " Bath ", status: "draft" };
  expect(describeTicket(ticket, new Date("2026-12-23T06:10:00Z"))).toBe("2 extra towels. Around 3:10 PM. Bath");
  expect(describeTicket({ ...ticket, type: "late_check_out", note: "", when: { kind: "at", time: "13:00" } })).toBe("Leave by 1:00 PM");
  expect(laterThan("22:30")).toEqual(["23:30"]);
  expect([quantityIn("2 bath towels", "extra_towels"), quantityIn("dalawang tuwalya po", "extra_towels"), quantityIn("40 pillows", "extra_pillows"), quantityIn("towels", "extra_towels")]).toEqual([2, 2, 6, 1]);
});
