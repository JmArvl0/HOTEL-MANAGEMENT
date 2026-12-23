// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ConciergeDesk } from "@/lib/concierge-guide";
import ConciergeFloat from "./concierge-float";
import { describe as describeTicket, laterThan, quantityIn, type Ticket } from "./concierge-ticket";

const desk: ConciergeDesk = {
  name: "Mia", stay: { id: "HVN-2841", room: "305", type: "Deluxe King", status: "checked_in", checkIn: "2026-12-22", checkOut: "2026-12-25", checkInTime: "15:00", checkOutTime: "11:00", night: 2, nights: 3, ready: true },
  breakfast: null, services: ["extra_towels", "housekeeping", "maintenance", "late_check_out", "general", "stay_extension"].map(value => ({ value, label: value })), requests: [], contact: { phone: "+63 2 8555 0100", email: "desk@haven.example", hours: "Open 24 hours", demo: false },
};
let current = desk, answer: () => Response, submit: () => Response;
beforeEach(() => {
  current = desk; answer = () => Response.json({ data: { replyText: "Check-out is at **11:00 AM**." } }); submit = () => Response.json({ data: [{ id: "r1", status: "open" }] }, { status: 201 });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => init?.method !== "POST" ? Response.json({ data: current }) : url.endsWith("/concierge") ? answer() : submit()));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const posts = (part: string) => vi.mocked(fetch).mock.calls.filter(([url, init]) => init?.method === "POST" && String(url).includes(part)).map(([, init]) => JSON.parse(String(init!.body)));
async function open() { render(<div className="customer-shell"><ConciergeFloat /></div>); fireEvent.click(screen.getByRole("button", { name: "Open concierge" })); await screen.findByText(/Good to have you here, Mia/); }
const ask = (text: string) => { fireEvent.change(screen.getByLabelText("Ask the concierge"), { target: { value: text } }); fireEvent.click(screen.getByRole("button", { name: "Send" })); };

describe("guest concierge", () => {
  it("opens on the guest's own stay, and Escape returns to its button", async () => {
    await open();
    expect(screen.getByText("Fri, Dec 25, 11:00 AM")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Ask the concierge"));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open concierge" }));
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
    fireEvent.click(screen.getByRole("button", { name: /Extra towels/ }));
    expect(posts("/requests")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "One more" }));
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText("Sent to the hotel team");
    expect(posts("/requests")).toEqual([{ reservationId: "HVN-2841", requestTypes: ["extra_towels"], description: "3 extra towels. As soon as possible", idempotencyKey: expect.any(String) }]);
  });

  it("retries a failed request with the same key, and uses a new key once it is edited", async () => {
    submit = () => Response.json({ error: "Unable to submit your request." }, { status: 409 });
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Extra towels/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(posts("/requests")).toHaveLength(2));
    fireEvent.click(await screen.findByRole("button", { name: "One more" }));
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(posts("/requests")).toHaveLength(3));
    const [first, second, third] = posts("/requests").map(body => body.idempotencyKey);
    expect(second).toBe(first); expect(third).not.toBe(first);
  });

  it("turns an AI draft into cards for the types the hotel offers", async () => {
    answer = () => Response.json({ data: { replyText: "Here are your requests.", actionDraft: { requestTypes: ["extra_towels", "stay_extension", "spa"], description: "towels" } } });
    await open(); ask("2 bath towels please");
    const card = within(await screen.findByRole("group", { name: "extra_towels, not sent yet" }));
    expect(card.getByText("2")).toBeTruthy();
    expect(screen.getAllByRole("group", { name: /not sent yet/ })).toHaveLength(1);
  });

  it("asks what is broken before sending a repair", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Something to fix/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(screen.getByRole("alert").textContent).toContain("Add a few words");
    expect(posts("/requests")).toEqual([]);
  });

  it("offers a person when the AI is unavailable", async () => {
    answer = () => Response.json({ data: null, message: "AI assistance is temporarily unavailable." });
    await open(); ask("Is the pool open?");
    await screen.findByText("AI assistance is temporarily unavailable.");
    expect(screen.getByRole("link", { name: /Call/ }).getAttribute("href")).toBe("tel:+63285550100");
  });

  it("offers no requests before a booking is confirmed", async () => {
    current = { ...desk, services: [], stay: { ...desk.stay!, status: "pending", ready: false, room: null, night: 0 } };
    render(<div className="customer-shell"><ConciergeFloat /></div>); fireEvent.click(screen.getByRole("button", { name: "Open concierge" }));
    await screen.findByText(/How can we help, Mia/);
    expect(screen.queryByRole("button", { name: /Extra towels|Late check-out/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Places nearby/ })).toBeTruthy();
  });

  it("withdraws an open request with its current version", async () => {
    current = { ...desk, requests: [{ id: "r9", version: 4, type: "housekeeping", text: "Housekeeping request: Around 3:00 PM", status: "open", canWithdraw: true, at: "2026-12-23T05:00:00Z" }] };
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Waiting for the team/ }));
    fireEvent.click(screen.getByRole("button", { name: /Withdraw/ }));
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
