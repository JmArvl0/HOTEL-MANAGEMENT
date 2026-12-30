// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AskBar from "./ask-bar";
import { fetchPublic } from "@/lib/client-errors";
import { askHavenAi } from "@/lib/ai/ask";
import type { AttentionItem } from "@/lib/ai/attention";

const at = "2026-12-23T01:00:00.000Z", later = "2099-01-01T00:00:00.000Z";
const item = (id: string, fact: string, change: Partial<AttentionItem> = {}): AttentionItem => ({ id, mark: `${id}-1`, tone: "bad", verb: "Review", fact, context: "Yesterday's cash shift", lines: [["Expected cash", "₱12,500"]], next: "Save the reason.", source: "Closed cash shifts", place: "financial", at, ...change });
const cash = item("cash", "₱500 short"), rate = item("rates", "₱5,300 Deluxe rate", { verb: "Approve", place: "room_types", context: "Sat, Dec 26" });
let list: { items: AttentionItem[]; missed: string[]; at: string } | null, asked: { question: string; history: unknown[] }[], reply: () => Response;
const onOpen = vi.fn();

beforeEach(() => {
  window.localStorage.clear(); onOpen.mockReset(); asked = [];
  list = { items: [cash, rate], missed: [], at };
  reply = () => Response.json({ data: { answer: "### Revenue is ₱32,500 lower\n\nFewer rooms were sold." }, toolCalls: ["getBusinessPerformance", "getRevenueForecast"], failedToolCalls: [], readAt: at });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes("/api/ai/attention")) return list ? Response.json({ data: list }) : Response.json({ error: "down" }, { status: 503 });
    if (String(url).includes("/api/ai/pulse?chart=")) return Response.json({ data: {
      title: String(url).endsWith("income") ? "Room income" : "Occupancy forecast", kind: "columns", series: ["Value"],
      points: [{ name: "Friday", label: "Fri", values: [80], marks: ["80"], text: "80" }],
    }, readAt: at });
    asked.push(JSON.parse(String(init?.body)));
    return reply();
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const NAMES: Record<string, string> = { financial: "Haven Money", room_types: "Room Types & Photos", overview: "Dashboard", insights: "Predictive Analytics" };
const bar = (login = "1", page = "overview") => <AskBar role="owner" userId="owner-1" login={login} page={page} pageName={place => NAMES[place]} onOpen={onOpen} />;
const show = (login = "1") => render(bar(login));
const summary = () => screen.findByRole("status", { name: "HAVEN AI summary" });
const field = () => screen.getByRole("textbox", { name: "Ask HAVEN AI" });

it("opens on Brief and leads an owner to the matching rate review through Guide", async () => {
  show();
  await summary();
  const button = (name: string | RegExp) => screen.getByRole("button", { name });
  fireEvent.click(button(/Open HAVEN AI/));
  expect(button("Brief").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button("Guide"));
  expect(button("Review rates").getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("button", { name: "New booking" })).toBeNull();
  fireEvent.click(button("Review details"));
  fireEvent.click(button("Open Room Types & Photos"));
  expect(onOpen).toHaveBeenCalledWith("room_types");
  expect(asked).toEqual([]);
});

it("loads Pulse only on demand and switches charts without sending a chat message", async () => {
  show();
  await summary();
  fireEvent.click(screen.getByRole("button", { name: /Open HAVEN AI/ }));
  expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("/pulse?"), expect.anything());
  fireEvent.click(screen.getByRole("button", { name: "Pulse" }));
  await screen.findByRole("figure", { name: "Occupancy forecast" });
  fireEvent.click(screen.getByRole("button", { name: "Income" }));
  await screen.findByRole("figure", { name: "Room income" });
  expect(screen.queryByRole("figure", { name: "Occupancy forecast" })).toBeNull();
  expect(asked).toEqual([]);
});

it("shows the summary once for each sign-in", async () => {
  const first = show();
  expect(within(await summary()).getByRole("heading").textContent).toBe("2 things need you today");
  first.unmount(); show();
  await screen.findByRole("button", { name: /Open HAVEN AI. 2 things/ });
  expect(screen.queryByRole("status", { name: "HAVEN AI summary" })).toBeNull();
  cleanup(); show("2");
  await summary();
});

it("starts with one short message, and shows the rest when asked", async () => {
  list = { items: [cash, rate, item("a", "Third"), item("b", "Fourth"), item("c", "Fifth")], missed: [], at };
  show();
  const first = within(await summary());
  expect(first.getAllByRole("button")[0].textContent).toBe("₱500 shortYesterday's cash shift (new)Review");
  expect(first.queryByRole("button", { name: /Fourth/ })).toBeNull();
  fireEvent.click(first.getByRole("button", { name: "See 2 more" }));
  const talk = within(screen.getByRole("region", { name: "HAVEN AI" }));
  for (const name of [/₱500 short/, /Fourth/, /Fifth/]) expect(talk.getByRole("button", { name })).toBeTruthy();
  expect(talk.queryByRole("button", { name: /See/ })).toBeNull();
});

it("closes the summary and the conversation when another page opens, and keeps the red dot", async () => {
  const view = show();
  await summary();
  view.rerender(bar("1", "financial"));
  expect(screen.queryByRole("status", { name: "HAVEN AI summary" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Open HAVEN AI. 2 things need you today" }));
  expect(screen.getByRole("region", { name: "HAVEN AI" })).toBeTruthy();
  view.rerender(bar("1", "reports"));
  expect(screen.queryByRole("region", { name: "HAVEN AI" })).toBeNull();
});

it("does not cover a new page when the list arrives late", async () => {
  const view = show();
  view.rerender(bar("1", "financial"));
  await screen.findByRole("button", { name: "Open HAVEN AI. 2 things need you today" });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  expect(screen.queryByRole("status", { name: "HAVEN AI summary" })).toBeNull();
});

it("keeps an opened item on the list, and opens its page", async () => {
  show();
  fireEvent.click(within(await summary()).getByRole("button", { name: /₱500 short/ }));
  const talk = screen.getByRole("region", { name: "HAVEN AI" });
  expect(within(talk).getByText("₱12,500")).toBeTruthy();
  expect(within(talk).getByRole("button", { name: /₱500 short/ }).getAttribute("data-opened")).toBe("true");
  expect(within(talk).getByRole("button", { name: /Deluxe rate/ }).getAttribute("data-opened")).toBeNull();
  expect(asked).toEqual([]);
  fireEvent.click(within(talk).getByRole("button", { name: "Open Haven Money" }));
  expect(onOpen).toHaveBeenCalledWith("financial");
  expect(screen.queryByRole("region", { name: "HAVEN AI" })).toBeNull();
});

it("says done and drops the count when the record is settled", async () => {
  show();
  fireEvent.click(within(await summary()).getByRole("button", { name: /₱500 short/ }));
  fireEvent.keyDown(document, { key: "Escape" });
  list = { items: [rate], missed: [], at: later };
  fireEvent.click(screen.getByRole("button", { name: /Open HAVEN AI/ }));
  await screen.findByRole("heading", { name: "1 thing needs you today" });
  expect(screen.getByText("Done. This is no longer on your list.")).toBeTruthy();
});

it("reads the list again after a save, and closes when the page changes", async () => {
  const { rerender } = show();
  await summary();
  list = { items: [rate], missed: [], at: later };
  await act(async () => { await fetchPublic("/api/housekeeping/tasks/T1/inspect", { method: "POST", body: "{}" }); });
  expect(await screen.findByRole("heading", { name: "1 thing needs you today" })).toBeTruthy();
  list = { items: [cash, rate], missed: [], at: later };
  rerender(bar("1", "rooms"));
  expect(screen.queryByRole("status", { name: "HAVEN AI summary" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: /Open HAVEN AI. 2 things/ }));
  expect(screen.getByRole("region", { name: "HAVEN AI" })).toBeTruthy();
  rerender(bar("1", "overview"));
  expect(screen.queryByRole("region", { name: "HAVEN AI" })).toBeNull();
});

it("hides an item for later and brings it back with undo", async () => {
  show();
  fireEvent.click(within(await summary()).getByRole("button", { name: /₱500 short/ }));
  fireEvent.click(screen.getByRole("button", { name: "Remind me later" }));
  expect(screen.getByRole("heading", { name: "1 thing needs you today" })).toBeTruthy();
  expect(screen.getByText(/Hidden until/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByRole("heading", { name: "2 things need you today" })).toBeTruthy();
});

it("keeps a paused reminder accessible from Shift activity after closing the panel", async () => {
  show();
  fireEvent.click(within(await summary()).getByRole("button", { name: /₱500 short/ }));
  fireEvent.click(screen.getByRole("button", { name: "Remind me later" }));
  cleanup();
  show();
  fireEvent.click(await screen.findByRole("button", { name: /Open HAVEN AI/ }));
  fireEvent.click(screen.getByRole("button", { name: "Shift activity" }));
  fireEvent.click(await screen.findByRole("button", { name: "Restore ₱500 short" }));
  expect(screen.getByRole("heading", { name: "2 things need you today" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Restore ₱500 short" })).toBeNull();
});

it("answers with its sources and the right pages, and sends the earlier turns", async () => {
  show();
  fireEvent.click(within(await summary()).getByRole("button", { name: /₱500 short/ }));
  expect(screen.queryByRole("button", { name: "How is revenue this month?" })).toBeNull(); // the item has its own next steps
  fireEvent.change(field(), { target: { value: "How is revenue this month?" } });
  fireEvent.submit(field().closest("form")!);
  await screen.findByRole("heading", { name: "Revenue is ₱32,500 lower" });
  expect(screen.getByText(/Business results, Revenue forecast, /)).toBeTruthy();
  expect(screen.getByText(/AI can make mistakes/)).toBeTruthy();
  expect(screen.getAllByTitle("Written by AI")).toHaveLength(1); // the item reply before it is not AI
  expect(screen.queryByRole("button", { name: "Open Dashboard" })).toBeNull(); // already on screen
  expect(screen.getByRole("button", { name: "Open Predictive Analytics" })).toBeTruthy();
  expect(asked[0].history).toHaveLength(2);
  expect(JSON.stringify(asked[0])).not.toContain("12,500");
  fireEvent.change(field(), { target: { value: "Why?" } });
  fireEvent.submit(field().closest("form")!);
  await waitFor(() => expect(asked).toHaveLength(2));
  expect(asked[1].history).toHaveLength(4);
});

it("moves what the person types in the header to the box under the conversation", async () => {
  show();
  await summary();
  fireEvent.change(field(), { target: { value: "H" } });
  const box = field() as HTMLInputElement;
  expect(within(screen.getByRole("region", { name: "HAVEN AI" })).getByRole("textbox")).toBe(box);
  expect(box.value).toBe("H");
  expect(document.activeElement).toBe(box);
});

it("keeps the question when AI fails, and never calls a failed read clear", async () => {
  list = null; reply = () => Response.json({ data: null });
  show();
  await act(async () => { await Promise.resolve(); });
  fireEvent.change(field(), { target: { value: "How is the cash?" } });
  await screen.findByRole("heading", { name: "Your list could not be checked" });
  fireEvent.submit(field().closest("form")!);
  expect((await screen.findByRole("alert")).textContent).toContain("HAVEN AI could not answer.");
  reply = () => Response.json({ data: { answer: "Fine." }, toolCalls: [] });
  fireEvent.click(screen.getByRole("button", { name: "Ask again" }));
  await screen.findByText("Fine.");
  expect(screen.queryByText("Nothing needs you right now")).toBeNull();
});

it("shows one line on a phone instead of a list over the first job", async () => {
  vi.stubGlobal("ResizeObserver", class { constructor(private run: (entries: unknown[]) => void) {} observe() { this.run([{ contentRect: { width: 390 } }]); } disconnect() {} });
  try {
    show();
    const line = (await screen.findByRole("button", { name: /need.? you today.*See list/ }));
    expect(screen.queryByRole("status", { name: "HAVEN AI summary" })).toBeNull();
    expect(screen.queryByText("₱500 short")).toBeNull();
    fireEvent.click(line);
    expect(await screen.findByRole("region", { name: "HAVEN AI" })).toBeTruthy();
    expect(screen.getByText("₱500 short")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /See list/ })).toBeNull();
  } finally { vi.unstubAllGlobals(); }
});

type Session = { lang: string; onresult: (event: unknown) => void; onerror: (event: unknown) => void; onend: () => void; start: () => void; stop: () => void; abort: () => void };
function speech() {
  const sessions: Session[] = [];
  vi.stubGlobal("webkitSpeechRecognition", class { lang = ""; onresult = vi.fn(); onerror = vi.fn(); onend = vi.fn(); start = vi.fn(); stop = vi.fn(); abort = vi.fn(); constructor() { sessions.push(this as unknown as Session); } });
  return { sessions, hear: (index: number, ...words: string[]) => act(() => sessions[index].onresult({ results: words.map(word => Object.assign([{ transcript: word.replace("~", "") }], { isFinal: !word.startsWith("~") })) })) };
}
async function openChat() { show(); fireEvent.click(await screen.findByRole("button", { name: /^Open HAVEN AI/ })); }
const mic = () => screen.getByRole("button", { name: "Speak your message" });

it("has no mic when the browser cannot listen", async () => {
  await openChat();
  expect(screen.queryByRole("button", { name: "Speak your message" })).toBeNull();
});

it("puts spoken words in the box after what was typed, and never sends them itself", async () => {
  const { sessions, hear } = speech();
  await openChat();
  fireEvent.change(field(), { target: { value: "Room 203:" } });
  fireEvent.click(mic());
  expect(sessions[0].lang).toBe("fil-PH");
  hear(0, "sira"); hear(0, "sira yung aircon");
  expect((field() as HTMLInputElement).value).toBe("Room 203: sira yung aircon");
  fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
  act(() => sessions[0].onend());
  expect(mic()).toBeTruthy();
  expect(asked).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(asked[0].question).toBe("Room 203: sira yung aircon"));
});

it("ignores words that arrive after sending, and remembers the language", async () => {
  const { sessions, hear } = speech();
  await openChat();
  fireEvent.click(mic());
  fireEvent.click(screen.getByRole("button", { name: "English" }));
  expect(sessions.map(session => session.lang)).toEqual(["fil-PH", "en-PH"]);
  expect(sessions[0].abort).toHaveBeenCalled();
  hear(0, "luma"); hear(1, "How is revenue");
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  hear(1, "How is revenue this month");
  await waitFor(() => expect(asked.map(entry => entry.question)).toEqual(["How is revenue"]));
  expect((field() as HTMLInputElement).value).toBe("");
  fireEvent.click(mic());
  expect(sessions[2].lang).toBe("en-PH");
});

it("says what to do when the microphone is blocked, and stops listening when the chat closes", async () => {
  const { sessions } = speech();
  await openChat();
  fireEvent.click(mic());
  act(() => { sessions[0].onerror({ error: "not-allowed" }); sessions[0].onend(); });
  expect(screen.getByRole("alert").textContent).toContain("The microphone is blocked");
  fireEvent.click(mic());
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(sessions[1].abort).toHaveBeenCalled();
});

it("keeps listening after a pause until the person stops, and shows unsure words in grey", async () => {
  const { sessions, hear } = speech();
  await openChat();
  fireEvent.click(mic());
  hear(0, "Sira yung aircon", "~sa room");
  expect(document.querySelector(".ab-grow span")?.textContent).toBe("sa room");
  hear(0, "Sira yung aircon", "sa room 203");
  expect(document.querySelector(".ab-grow span")).toBeNull();
  act(() => { sessions[0].onerror({ error: "no-speech" }); sessions[0].onend(); });
  expect(sessions).toHaveLength(2);
  hear(1, "~pakiayos");
  fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
  expect(sessions[1].stop).toHaveBeenCalled();
  hear(1, "pakiayos po");
  act(() => sessions[1].onend());
  expect(sessions).toHaveLength(2);
  expect((field() as HTMLTextAreaElement).value).toBe("Sira yung aircon sa room 203 pakiayos po");
  expect(mic()).toBeTruthy();
});

it("turns a forgotten mic off after two quiet minutes, and gives up when it cannot listen", async () => {
  const { sessions } = speech();
  await openChat();
  vi.useFakeTimers();
  try {
    fireEvent.click(mic());
    act(() => { vi.advanceTimersByTime(119_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => { vi.advanceTimersByTime(2_000); });
    expect(screen.getByRole("alert").textContent).toContain("heard nothing for 2 minutes");
    expect(sessions[0].abort).toHaveBeenCalled();
    fireEvent.click(mic());
    for (const index of [1, 2, 3]) act(() => sessions[index].onend());
    expect(sessions).toHaveLength(4);
    expect(screen.getByRole("alert").textContent).toContain("I could not hear that");
  } finally { vi.useRealTimers(); }
});

it("sends with Enter and starts a new line with Shift and Enter", async () => {
  await openChat();
  fireEvent.change(field(), { target: { value: "How is revenue" } });
  fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
  expect(asked).toEqual([]);
  fireEvent.keyDown(field(), { key: "Enter" });
  await waitFor(() => expect(asked[0].question).toBe("How is revenue"));
});

it("answers a question another part of the page asked, with the page on screen, then suggests what to ask next", async () => {
  reply = () => Response.json({ data: { answer: "Order towels today." }, toolCalls: ["getWeekPlan"], failedToolCalls: [], readAt: at });
  render(bar("1", "insights"));
  await summary();
  act(() => askHavenAi("What should I do first from this week's plan?"));
  await screen.findByText("Order towels today.");
  expect(asked[0]).toMatchObject({ question: "What should I do first from this week's plan?", page: "insights" });
  fireEvent.click(screen.getByRole("button", { name: "What changed in the forecast, and why?" }));
  await waitFor(() => expect(asked).toHaveLength(2));
  await waitFor(() => expect(screen.queryByRole("button", { name: "What changed in the forecast, and why?" })).toBeNull());
});
