// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CashHandovers } from "./cash-handovers";

const closed = { id: "drawer-1", status: "closed", opened_at: "2026-10-10T10:00:00Z", closed_at: "2026-10-10T17:00:00Z", variance: -10.50 };
const active = { id: "drawer-2", status: "open", opened_at: "2026-10-11T10:00:00Z" };
const note = {
  id: "first", source_id: "drawer-1", source_type: "cash_shift", summary: "Check the refund receipt",
  submitted_at: "2026-10-11T05:00:00Z", submitted_by: "jo", follow_up_user_id: "lia",
  acknowledged_at: null, resolved_at: null, resolution: null, version: 1, department: "front_desk",
};
const staff = [{ id: "jo", name: "Jo Cruz" }, { id: "lia", name: "Lia Reyes" }];
const handovers = [
  { ...note, id: "room", source_type: "reservation", summary: "Private reservation note" },
  { ...note, id: "other", summary: "Check the signed envelope", follow_up_user_id: "jo", source_id: "older" },
  { ...note, id: "new", summary: "Confirm the cash count", submitted_at: "2026-10-11T06:00:00Z" },
  note,
  { ...note, id: "past", summary: "Previous issue", acknowledged_at: "2026-10-11T05:10:00Z", resolved_at: "2026-10-11T05:30:00Z", resolution: "Filed the duplicate" },
];
const props = () => ({
  actorId: "lia", role: "front_desk" as const, now: Date.parse("2026-10-11T11:00:00Z"), preview: true, shifts: [active, closed],
  onCreateHandover: vi.fn(), onOpen: vi.fn(), onViewHandovers: vi.fn(), onViewHistory: vi.fn(), onViewShift: vi.fn(), onOpenReport: vi.fn(),
});
function stubFeed(rows = handovers) {
  const read = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method) throw new Error("Unexpected write");
    if (url === "/api/staff/handovers") return Response.json({ data: { staff, handovers: rows } });
    if (url === "/api/accounting/cash-shifts/drawer-1/follow-up") return Response.json({ data: {
      handovers: [note], reportDate: "2026-10-11", report: { status: "submitted" }, includesClose: false,
    } });
    return Response.json({}, { status: 404 });
  });
  vi.stubGlobal("fetch", read);
  return read;
}
const button = (name: string) => screen.getByRole("button", { name });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("surfaces the oldest assigned cash note, then the server's report day and stale snapshot warning", async () => {
  const read = stubFeed();
  const p = props();
  render(<CashHandovers {...p} />);
  await screen.findByText(note.summary);
  await screen.findByText(/This drawer closed after the saved report/);
  expect(screen.queryByText("Private reservation note")).toBeNull();
  fireEvent.click(button("View follow-up"));
  fireEvent.click(button("Open daily report"));
  fireEvent.click(button("New handover"));
  expect(p.onOpen).toHaveBeenCalledWith("first");
  expect(p.onOpenReport).toHaveBeenCalledWith("2026-10-11");
  expect(p.onCreateHandover).toHaveBeenCalledWith(closed);
  expect(read.mock.calls.every(([, init]) => !init?.method)).toBe(true);
});

it("offers creation on an open drawer without looking up a report or pretending it was closed", async () => {
  const read = stubFeed([]);
  const p = props();
  render(<CashHandovers {...p} shifts={[active]} />);
  await screen.findByText(/No open cash handovers/);
  fireEvent.click(button("New handover"));
  fireEvent.click(button("View handovers"));
  expect(p.onCreateHandover).toHaveBeenCalledWith(active);
  expect(p.onViewHandovers).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Daily report")).toBeNull();
});

it("keeps Manager review separate from Front Desk actions, with no operational read for Owner", async () => {
  const read = stubFeed();
  const p = props();
  const { rerender } = render(<CashHandovers {...p} role="manager" actorId="manager" />);
  await screen.findByText(/Short by.*10\.50/);
  fireEvent.click(screen.getByRole("button", { name: /Review closed drawer/ }));
  fireEvent.click(screen.getByRole("button", { name: /Shift history/ }));
  expect(p.onViewShift).toHaveBeenCalledWith(closed.id);
  expect(p.onViewHistory).toHaveBeenCalledOnce();
  expect(screen.queryByText("New handover")).toBeNull();
  expect(screen.queryByText("Daily report")).toBeNull();
  rerender(<CashHandovers {...p} role="owner" />);
  expect(screen.queryByRole("region")).toBeNull();
  expect(read).toHaveBeenCalledTimes(1);
});

it("uses the selected note for history, shift details, source availability and Operations", async () => {
  stubFeed();
  const p = props();
  render(<CashHandovers {...p} preview={false} />);
  const detail = () => within(screen.getByRole("article", { name: "Selected handover" }));
  await screen.findByRole("heading", { name: note.summary });
  expect(screen.queryByText("Private reservation note")).toBeNull();
  const history = detail().getByText("Handover history");
  fireEvent.click(history);
  expect(history.closest("details")?.open).toBe(true);
  expect(detail().getByText(/Jo Cruz · /)).toBeTruthy();
  fireEvent.click(button("View shift"));
  expect(p.onViewShift).toHaveBeenCalledWith("drawer-1");
  fireEvent.click(button("Review to acknowledge"));
  expect(p.onOpen).toHaveBeenCalledWith("first");
  fireEvent.click(screen.getByRole("button", { name: /Check the signed envelope/ }));
  expect(detail().getByText("The linked drawer is unavailable.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "View shift" })).toBeNull();
  fireEvent.click(button("View follow-up"));
  expect(p.onOpen).toHaveBeenLastCalledWith("other");
});

it("filters notes by staff, status, and resolution, and recovers from no matches", async () => {
  stubFeed();
  const p = props();
  render(<CashHandovers {...p} preview={false} />);
  await screen.findByRole("heading", { name: note.summary });
  const search = screen.getByRole("searchbox", { name: "Search cash handovers" });
  fireEvent.change(search, { target: { value: "reyes" } });
  await screen.findByRole("heading", { name: note.summary });
  fireEvent.change(search, { target: { value: "duplicate" } });
  await screen.findByText("No matching handovers");
  fireEvent.click(button("Handover status"));
  fireEvent.click(screen.getByRole("option", { name: "Resolved" }));
  expect(screen.getByText("Filed the duplicate")).toBeTruthy();
  fireEvent.click(button("View resolution"));
  expect(p.onOpen).toHaveBeenCalledWith("past");
  fireEvent.change(search, { target: { value: "not here" } });
  await screen.findByText("No matching handovers");
  fireEvent.click(button("Show all handovers"));
  expect(screen.getByRole("heading", { name: note.summary })).toBeTruthy();
});
