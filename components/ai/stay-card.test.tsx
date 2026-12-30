// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StayStep } from "@/lib/ai/actions";
import type { Graph } from "@/lib/ai/graph";
import { ActionButtons } from "./confirm-action";
import { GraphCard } from "./graph-card";
import { StayCard } from "./stay-card";

const STAY: StayStep = { step: "extend", reservationId: "rsv1", guest: "Ana Reyes", room: "203", roomType: "Garden Twin", checkIn: "2026-12-24", checkOut: "2026-12-27" };
let preview: () => Response, saved: () => Response, rooms: Record<string, object>, sent: { url: string; body: Record<string, unknown> }[];
const onDone = vi.fn(), onOpen = vi.fn();
const show = (change: Partial<StayStep>) => render(<StayCard step={{ ...STAY, ...change }} today="2026-12-26" onDone={onDone} onOpen={onOpen} />);
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const cost = (change = {}) => Response.json({ data: { nights: 4, additionalAmount: 5800, projectedTotal: 23200, roomConflict: false, roomHeld: false, ...change } });

beforeEach(() => {
  onDone.mockReset(); onOpen.mockReset(); sent = []; preview = () => cost(); saved = () => Response.json({ data: {} });
  rooms = { "203": { roomType: "Garden Twin", problem: "Room 203 is not available.", others: ["204", "206"] }, "204": { roomType: "Garden Twin", problem: null, others: [] }, "301": { roomType: "Deluxe King", problem: null, others: [] } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") { sent.push({ url, body: JSON.parse(String(init.body)) }); return saved(); }
    if (url.includes("extend-preview")) return preview();
    return Response.json({ data: rooms[new URL(url, "http://x").searchParams.get("room")!] });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("extends a stay only after the price is known, and a second press uses the same key", async () => {
  show({ newCheckOut: "2026-12-28" });
  expect(button("Confirm").disabled).toBe(true);
  await screen.findByText("₱23,200");
  saved = () => Response.json({ error: "HAVEN could not tell if this was saved.", outcome: "unknown" }, { status: 503 });
  fireEvent.click(button("Confirm"));
  await screen.findByRole("alert");
  saved = () => Response.json({ data: {} });
  fireEvent.click(button("Check and send again"));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(sent).toHaveLength(2);
  expect(sent[0]).toEqual(sent[1]);
  expect(sent[0]).toMatchObject({ url: "/api/front-desk/reservations/rsv1/extend", body: { checkOut: "2026-12-28", reason: "Asked through HAVEN AI" } });
  expect(onDone.mock.calls[0][0]).toBe("Room 203 now stays until Dec 28, 2026. ₱5,800 was added to the bill.");
});

it("does not extend into another guest's booking", async () => {
  preview = () => cost({ roomConflict: true });
  show({ newCheckOut: "2026-12-28" });
  expect((await screen.findByRole("alert")).textContent).toContain("booked by another guest");
  expect(button("Confirm").disabled).toBe(true);
  fireEvent.click(button("Open booking"));
  expect(onOpen).toHaveBeenCalledWith("booking", { id: "rsv1", guest: "Ana Reyes" });
});

it("moves a guest to a ready room of the same type, and leaves another type to the Manager", async () => {
  show({ step: "change-room", newRoom: "301", reason: "Air-conditioning is broken" });
  expect((await screen.findByRole("alert")).textContent).toContain("The Manager must approve");
  expect(button("Confirm").disabled).toBe(true);
  fireEvent.click(await screen.findByRole("button", { name: "Room 204" }));
  await waitFor(() => expect(button("Confirm").disabled).toBe(false));
  fireEvent.click(button("Confirm"));
  await waitFor(() => expect(onDone).toHaveBeenCalledWith("The guest in room 203 moved to room 204."));
  expect(sent).toEqual([{ url: "/api/front-desk/reservations/rsv1/change-room", body: { room: "204", reason: "Air-conditioning is broken" } }]);
});

it("updates automatic priority when the Front Desk edits an AI draft before sending", async () => {
  show({ step: "request", request: "VIP wants two extra towels", team: "housekeeping" });
  expect(screen.getByText(/Automatic priority · normal/)).toBeTruthy();
  expect(screen.queryByRole("group", { name: /how soon/i })).toBeNull();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Broken glass on the bed" } });
  expect(screen.getByText(/Automatic priority · urgent/)).toBeTruthy();
  fireEvent.click(button("Send request"));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(sent[0].body).toEqual({ department: "housekeeping", description: "Broken glass on the bed", priority: "urgent" });
});

it("sends a request once, and never offers to send it again when the result is unknown", async () => {
  saved = () => Response.json({ error: "Not sure.", outcome: "unknown" }, { status: 503 });
  show({ step: "request", request: "2 extra towels", team: "housekeeping" });
  fireEvent.click(button("Send request"));
  await screen.findByRole("alert");
  expect(sent).toEqual([{ url: "/api/front-desk/reservations/rsv1/requests", body: { department: "housekeeping", description: "2 extra towels", priority: "normal" } }]);
  expect(screen.queryByRole("button", { name: "Send request" })).toBeNull();
  expect(button("Open booking")).toBeTruthy();
});

it("opens the real screen for check-in, checkout and payment, and saves nothing", () => {
  for (const [step, name] of [["check-in", "Open check-in"], ["check-out", "Open checkout"], ["payment", "Open payment"]] as const) {
    show({ step }); fireEvent.click(button(name));
    expect(onOpen).toHaveBeenLastCalledWith(step, { id: "rsv1", guest: "Ana Reyes" });
    cleanup();
  }
  expect(sent).toEqual([]);
});

it("shows the cleaning checklist before a room is finished, and keeps one key for an inspection", async () => {
  render(<ActionButtons actions={[{ kind: "task-finish", id: "t1", label: "Finish cleaning room 203", effect: "Confirm only if all of these are done." }]} />);
  fireEvent.click(button("Finish cleaning room 203"));
  for (const text of ["Bed made with clean linen", "Bathroom clean", "Trash removed", "Towels and amenities restocked", "No damage found"]) {
    expect(button("Confirm").hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: text }));
  }
  expect(sent).toHaveLength(0);
  expect(button("Confirm").hasAttribute("disabled")).toBe(false);
  fireEvent.click(button("Confirm"));
  await screen.findByText(/Cleaning is finished/);
  expect(sent[0]).toEqual({ url: "/api/housekeeping/tasks/t1/complete", body: { checklist: { bed_and_linen: true, bathroom: true, trash: true, amenities: true, damage_found: false } } });
  cleanup(); sent = []; saved = () => Response.json({ error: "Try again." }, { status: 409 });
  render(<ActionButtons actions={[{ kind: "inspect-fail", id: "t2", label: "Send room 101 back to clean", effect: "Housekeeping cleans it again." }]} />);
  fireEvent.click(button("Send room 101 back to clean"));
  expect(button("Confirm").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Bathroom floor is wet" } });
  fireEvent.click(button("Confirm")); await screen.findByRole("alert");
  fireEvent.click(button("Confirm")); await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[0]).toEqual(sent[1]);
  expect(sent[0].body).toMatchObject({ result: "failed", reason: "Bathroom floor is wet" });
});

it("reads out every value of a graph", () => {
  const point = (label: string, values: number[]) => ({ label, name: `${label}, Dec`, values, marks: [`${values[0] + values[1]}%`], text: `${values[0]}% booked, ${values[0] + values[1]}% expected` });
  const graph: Graph = { title: "How full each night is", kind: "columns", series: ["Booked", "Expected to be added"], max: 100, points: [point("Fri", [40, 10]), point("Sat", [60, 25])] };
  render(<GraphCard graph={graph} />);
  expect(button("Sat, Dec: 60% booked, 85% expected").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button("Fri, Dec: 40% booked, 50% expected"));
  expect(screen.getByRole("status").textContent).toContain("40% booked, 50% expected");
  fireEvent.keyDown(button("Fri, Dec: 40% booked, 50% expected"), { key: "End" });
  expect(screen.getByRole("status").textContent).toContain("60% booked, 85% expected");
  cleanup();
  render(<GraphCard graph={{ title: "Room income", kind: "rows", series: ["Income"], points: [{ label: "This month so far", name: "This month so far", values: [252000], marks: ["₱252,000"], text: "₱252,000" }] }} />);
  fireEvent.click(screen.getByText("View all figures"));
  expect(screen.getByRole("table", { name: "Room income" }).textContent).toContain("₱252,000");
});
