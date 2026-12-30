// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AskBar from "./ask-bar";
import type { AttentionRole } from "@/lib/ai/attention";

const JUAN = { id: "g1", name: "Juan Dela Cruz", email: "juan@example.com", phone: "+639171234567" };
const TWIN = { id: "t1", name: "Garden Twin", beds: "Twin", maxGuests: 2, nights: 1, availableUnits: 2, subtotal: 5800 };
let guests: object[], room: object, assign: () => Response, create: () => Response, sent: { url: string; body: Record<string, unknown> }[];
const onOpen = vi.fn(), onOpenStay = vi.fn();

beforeEach(() => {
  window.localStorage.clear(); onOpen.mockReset(); sent = []; guests = [JUAN];
  room = { room: "203", roomType: "Garden Twin", problem: null, others: [] };
  create = () => Response.json({ data: { reservation_id: "rsv1", confirmation_number: "HVN-1001", guest_name: "Juan Dela Cruz", total: 5800 } }, { status: 201 });
  assign = () => Response.json({ data: "a1" });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") { sent.push({ url, body: JSON.parse(String(init.body)) }); return url.endsWith("/assign") ? assign() : url.endsWith("/ask") ? Response.json({ data: { answer: "Fine." }, toolCalls: [] }) : create(); }
    if (url.includes("/attention")) return Response.json({ data: { items: [], missed: [], at: "2026-12-26T01:00:00Z" } });
    if (url.includes("/guests?")) return Response.json({ data: guests });
    if (url.includes("/booking-room?")) return Response.json({ data: { ...room, room: new URL(url, "http://x").searchParams.get("room") } });
    if (url.includes("/availability?")) return Response.json({ data: [TWIN] });
    if (url.includes("requestId=")) return Response.json({ data: { reservation_id: "rsv1", confirmation_number: "HVN-1001", guest_name: "Juan Dela Cruz" } });
    throw new Error(url);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function say(text: string, role: AttentionRole = "front_desk") {
  render(<AskBar role={role} userId="u1" login="1" page="overview" pageName={place => place === "reservations" ? "Bookings" : undefined} onOpen={onOpen} onOpenStay={onOpenStay} />);
  tell(text);
}
function tell(text: string) {
  const field = screen.getByRole("textbox", { name: "Ask HAVEN AI" });
  fireEvent.change(field, { target: { value: text } });
  fireEvent.submit(screen.getByRole("textbox", { name: "Ask HAVEN AI" }).closest("form")!);
}
const confirm = () => screen.getByRole("button", { name: "Confirm booking" }) as HTMLButtonElement;
const ready = () => waitFor(() => expect(confirm().disabled).toBe(false), { timeout: 3000 });

it("books a saved guest in the room after one confirmation, and the AI never gets the name", async () => {
  say("Book Juan Dela Cruz in room 203 tomorrow, 2 guests");
  await ready();
  expect(screen.getByText("₱5,800")).toBeTruthy();
  expect(sent).toEqual([]);
  fireEvent.click(confirm());
  await screen.findByText("Booked for Juan Dela Cruz");
  expect(sent.map(({ url }) => url)).toEqual(["/api/front-desk/reservations", "/api/front-desk/reservations/rsv1/assign"]);
  expect(sent[0].body).toMatchObject({ guestId: "g1", guestName: "", roomType: "Garden Twin", quotedTotal: 5800, guests: 2, source: "Front Desk" });
  expect(sent[1].body).toMatchObject({ room: "203" });
  // Closing and opening HAVEN AI keeps the result, so nobody books twice.
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Open HAVEN AI" }));
  expect(screen.getByText("Booked for Juan Dela Cruz")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Confirm booking" })).toBeNull();
  tell("What should I do first?");
  await screen.findByText("Fine.");
  expect(JSON.stringify(sent[2])).not.toContain("Juan");
  fireEvent.click(screen.getByRole("button", { name: "Open booking" }));
  expect(onOpenStay).toHaveBeenCalledWith("booking", { id: "rsv1", guest: "Juan Dela Cruz" });
});

it("makes the person choose when several guests fit", async () => {
  guests = [JUAN, { ...JUAN, id: "g2", email: "other@example.com" }];
  say("Book Juan Dela Cruz in room 203");
  const other = await screen.findByRole("radio", { name: /other@example.com/ }, { timeout: 3000 });
  await screen.findByText("₱5,800", {}, { timeout: 3000 });
  expect(confirm().disabled).toBe(true);
  fireEvent.click(other);
  await ready();
  fireEvent.click(confirm());
  await screen.findByText("Booked for Juan Dela Cruz");
  expect(sent[0].body).toMatchObject({ guestId: "g2" });
});

it("asks a new guest's email and phone before it can be confirmed", async () => {
  guests = [];
  say("Book Ana Reyes in room 203");
  fireEvent.change(await screen.findByLabelText("Email", {}, { timeout: 3000 }), { target: { value: "ana@example.com" } });
  expect(confirm().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "0917 123 4567" } });
  await ready();
  fireEvent.click(confirm());
  await waitFor(() => expect(sent[0].body).toMatchObject({ guestName: "Ana Reyes", email: "ana@example.com", phone: "0917 123 4567", source: "Walk-In" }));
});

it("does not book a room that is not ready, and offers one that is", async () => {
  room = { roomType: "Garden Twin", problem: "Room 101 is waiting for inspection.", others: ["102"] };
  say("Book Juan Dela Cruz in room 101");
  expect((await screen.findByText(/Room 101 is waiting for inspection/, {}, { timeout: 3000 })).textContent).toContain("These rooms are ready:");
  expect(confirm().disabled).toBe(true);
  room = { roomType: "Garden Twin", problem: null, others: [] };
  fireEvent.click(screen.getByRole("button", { name: "Room 102" }));
  await ready();
  fireEvent.click(confirm());
  await waitFor(() => expect(sent[1]?.body).toMatchObject({ room: "102" }));
});

it("says the booking is saved when only the room could not be set", async () => {
  assign = () => Response.json({ error: "That room was assigned by another staff member." }, { status: 409 });
  say("Book Juan Dela Cruz in room 203");
  await ready();
  fireEvent.click(confirm());
  expect((await screen.findByRole("alert")).textContent).toContain("The booking is saved, but room 203 was not set. That room was assigned by another staff member.");
  expect(screen.getByText("Not chosen yet")).toBeTruthy();
});

it("looks up a booking whose answer was lost instead of sending it again", async () => {
  create = () => { throw new Error("The network dropped after commit"); };
  say("Book Juan Dela Cruz in room 203");
  await ready();
  fireEvent.click(confirm());
  fireEvent.click(await screen.findByRole("button", { name: "Check booking" }));
  await screen.findByText("Booked for Juan Dela Cruz");
  expect(sent.filter(({ url }) => url === "/api/front-desk/reservations")).toHaveLength(1);
});

it("reviews manually entered details without booking until the final confirmation", async () => {
  say("Book a guest");
  expect((screen.getByLabelText("Guest name") as HTMLInputElement).value).toBe("");
  const review = () => screen.getByRole<HTMLButtonElement>("button", { name: "Review booking" });
  expect(review().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Guest name"), { target: { value: "Juan Dela Cruz" } });
  fireEvent.change(screen.getByLabelText("Room number"), { target: { value: "203" } });
  await waitFor(() => expect(review().disabled).toBe(false), { timeout: 3000 });
  fireEvent.click(review());
  expect(screen.getByText("₱5,800")).toBeTruthy();
  expect(screen.getByText("Review").getAttribute("aria-current")).toBe("step");
  expect(sent).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Change" }));
  expect(screen.getByLabelText<HTMLInputElement>("Room number").value).toBe("203");
  fireEvent.click(review());
  fireEvent.click(confirm());
  await screen.findByText("Booked for Juan Dela Cruz");
  expect(sent.filter(({ url }) => url === "/api/front-desk/reservations")).toHaveLength(1);
});

it("refuses booking for other roles", () => {
  say("Book Juan Dela Cruz in room 203", "manager");
  expect(screen.getByText(/Only Front Desk can make a booking/)).toBeTruthy();
  expect(sent).toEqual([]);
});
