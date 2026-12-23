// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HavenAi from "@/components/haven-ai/haven-ai";
import { staffSections, type Section } from "@/config/role-navigation";

const at = "2026-12-23T01:41:00Z";
const overview = (requests: number | null = 6) => ({ today: "2026-12-23", approvals: { data: 2, at },
  board: { at, data: { occupied: 18, serviceable: 32, ready: 9, dirty: 5, blocked: 4, toInspect: 0, arrivalTotal: 7, departureTotal: 6, arrivalRemaining: 3, departureRemaining: 2, arrivals: [], departures: [] } },
  work: { at, data: { housekeeping: 8, maintenance: 7, requests, trips: 0, freshness: { housekeeping: at, maintenance: at, requests: requests === null ? null : at, transport: at }, overdueHousekeeping: 0, overdueRequests: requests === null ? null : 2, criticalMaintenance: 1 } } });
const insights = { generatedAt: at, views: ["occupancy", "housekeeping", "inventory"], housekeeping: { days: [{ date: "2026-12-24", checkoutCleans: 5, stayoverServices: 14, inspections: 5 }] },
  occupancy: { today: "2026-12-23", days: [{ date: "2026-12-24", totalRooms: 36, serviceableRooms: 32, overbookedRooms: 0, knownOccupied: 21, knownOccupancyPct: 58, predictedOccupied: 23, predictedOccupancyPct: 64, dataQuality: "medium", basisObservations: 16 }] },
  inventory: { items: [{ name: "Bath towels", unit: "pieces", currentStock: 24, predictedConsumption: 38, projectedShortage: 14, belowReorderPoint: false }] } };
const brief = { data: { summary: "A busy day.", warnings: ["Watch room 305."], prediction_explanations: [], priority_actions: [{ action: "Settle the oldest request", rationale: "2 were late.", queue: "guest_requests" }, { action: "Restock bath towels", rationale: "14 short.", queue: "inventory" }, { action: "Walk the lobby", rationale: "", queue: "payments" }] }, generatedAt: "2026-12-22T22:12:00Z" };
const off = { data: null, message: "AI assistance is temporarily unavailable." };
const reply = (answer: string, more = {}) => ({ data: { answer }, toolCalls: ["getOccupancyForecast"], failedToolCalls: [], readAt: at, ...more });

type Reply = { body: unknown; status?: number };
let replies: Record<string, Reply>, asked: { question: string; history: { role: string; text: string }[] }[];
beforeEach(() => {
  asked = [];
  replies = { "/api/staff/command-center": { body: { data: overview() } }, "/api/analytics/insights": { body: { data: insights } }, "/api/ai/brief": { body: brief }, "/api/ai/ask": { body: reply("21 rooms are booked.") } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.body) asked.push(JSON.parse(String(init.body)));
    const { body, status = 200 } = replies[url.split("?")[0]];
    return Response.json(body, { status });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function show(allowed: readonly Section[] = staffSections("manager")) { const onOpen = vi.fn(); render(<HavenAi allowed={allowed} onOpen={onOpen} />); return onOpen; }
const tile = (name: RegExp) => screen.findByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));
const click = (name: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) => fireEvent.click(scope.getByRole("button", { name }));

it("leads with the most urgent record and opens a figure to its source", async () => {
  const onOpen = show();
  expect(await screen.findByText("2 guest requests are past due")).toBeTruthy();
  fireEvent.click(await tile(/^Supplies short, 1, Bath towels, short by 14, forecast$/));
  expect(dialog().getByText("Predictive Analytics, read at 9:41 AM on December 23")).toBeTruthy();
  expect(dialog().getByText("38 pieces")).toBeTruthy();
  click("Open Hotel Supplies", dialog());
  expect(onOpen).toHaveBeenCalledWith("stock");
});

it("keeps every live figure when AI is off", async () => {
  replies["/api/ai/brief"] = { body: off };
  show();
  expect(await screen.findByText("Suggestions could not be written.")).toBeTruthy();
  expect(await tile(/^Guest requests, 6, 2 past due$/)).toBeTruthy();
  replies["/api/ai/brief"] = { body: brief };
  click("Try again");
  expect(await screen.findByText("Settle the oldest request")).toBeTruthy();
});

it("marks only the failed figure and never shows it as zero", async () => {
  replies["/api/staff/command-center"] = { body: { data: overview(null) } };
  show();
  fireEvent.click(await tile(/^Guest requests, Could not be checked$/));
  expect(dialog().getByText(/This is not zero/)).toBeTruthy();
  expect(await tile(/^Rides today, 0, None left$/)).toBeTruthy();
  expect(screen.getByText(/Guest requests could not be checked, so look there too/)).toBeTruthy();
  replies["/api/staff/command-center"] = { body: { data: overview() } };
  click("Try again", dialog());
  expect(await dialog().findByText("2 past due")).toBeTruthy();
});

it("shows when suggestions were written, beside the live figure", async () => {
  show();
  expect(await screen.findByText("Written at 6:12 AM on December 23 from the figures at that time")).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Now: 6 requests open" })).toBeTruthy();
  replies["/api/ai/brief"] = { body: { error: "Brief refresh limit reached. Try again in a few minutes." }, status: 429 };
  click("Write again");
  expect(await screen.findByText(/Brief refresh limit reached/)).toBeTruthy();
  expect(screen.getByText("Settle the oldest request")).toBeTruthy();
  expect(screen.getByText(/Written at 6:12 AM/)).toBeTruthy();
});

it("shows no button for a page the role cannot open or a tag it does not know", async () => {
  show(["overview", "ai", "inventory"]);
  const list = within(await screen.findByRole("region", { name: "Suggestions from AI" }));
  expect(await list.findByRole("button", { name: "Open Hotel Supplies" })).toBeTruthy();
  expect(list.getAllByRole("button", { name: /^Open / })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Open Guest Requests" })).toBeNull();
  fireEvent.click(await tile(/^Guest requests, 6/));
  expect(dialog().queryByRole("button", { name: /^Open/ })).toBeNull();
});

it("asks, shows the records used and failed, and sends a long answer back with a follow-up", async () => {
  const long = "a".repeat(2400);
  replies["/api/ai/ask"] = { body: reply(long, { failedToolCalls: ["getGuestRequestSummary"] }) };
  show();
  await screen.findByText("2 guest requests are past due");
  click("How full are we tomorrow?");
  expect(await dialog().findByText(long)).toBeTruthy();
  expect(dialog().getByText("Some records could not be read.")).toBeTruthy();
  expect(dialog().getByRole("button", { name: "Guest requests: not read" })).toBeTruthy();
  click("Room forecast", dialog());
  expect(dialog().getByText(/Based on 16 past nights/)).toBeTruthy();
  click("Back to the answer", dialog());
  replies["/api/ai/ask"] = { body: reply("Second answer.") };
  fireEvent.change(dialog().getByLabelText("Ask about the hotel"), { target: { value: "And after that?" } });
  click("Ask", dialog());
  expect(await dialog().findByText("Second answer.")).toBeTruthy();
  expect(asked[1]).toEqual({ question: "And after that?", history: [{ role: "user", text: "How full are we tomorrow?" }, { role: "assistant", text: long }] });
});

it("keeps the question after a failure and leaves the failed try out of the history", async () => {
  replies["/api/ai/ask"] = { body: off };
  show();
  await screen.findByText("2 guest requests are past due");
  fireEvent.change(screen.getByLabelText("Ask about the hotel"), { target: { value: "Is **anything** low?" } });
  click("Ask");
  expect((await dialog().findByRole("alert")).textContent).toContain("Your question is still here");
  const field = dialog().getByLabelText("Ask about the hotel") as HTMLInputElement;
  expect(field.value).toBe("Is **anything** low?");
  replies["/api/ai/ask"] = { body: reply("- **Towels** are low") };
  click("Ask", dialog());
  await waitFor(() => expect(dialog().getByText("Towels").tagName).toBe("STRONG"));
  expect(dialog().getByText("Is **anything** low?")).toBeTruthy();
  expect(asked[1].history).toEqual([]);
});
