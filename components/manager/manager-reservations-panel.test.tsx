// @vitest-environment jsdom
// Render-layer tests for the Manager reservations page: what needs attention, who
// fixes it, and where each action leads. All handlers are stubbed; nothing is changed.
import { afterEach, afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ManagerReservationsPanel } from "./manager-reservations-panel";
import type { RecordItem } from "@/lib/types";

// The panel derives "today" from the wall clock (Asia/Manila). The fixtures below
// hardcode 2026-09-08 as "today", so pin the clock for the whole file — otherwise
// the fixtures rot by one day every midnight.
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-08T12:00:00+08:00"));
});
afterAll(() => vi.useRealTimers());
afterEach(cleanup);

// Arrival today with no room → "Room assignment pending"; overdue checkout → high.
const arrivalToday = {
  id: "r1", confirmation_number: "HV-2001", guest_name: "Reyes", status: "confirmed",
  check_in: "2026-09-08", check_out: "2026-09-10", room_number: null, room_type: "Deluxe King",
  source: "Website", total: 8900, folio_balance: 0,
} as RecordItem;
const overdue = {
  id: "r2", confirmation_number: "HV-2002", guest_name: "Cruz", status: "checked_in",
  check_in: "2026-08-25", check_out: "2026-09-06", room_number: "302", room_type: "Twin",
  source: "Direct", total: 7200, folio_balance: 500,
} as RecordItem;
const approvalPending = {
  id: "r3", confirmation_number: "HV-2003", guest_name: "Lim", status: "confirmed",
  check_in: "2026-09-08", check_out: "2026-09-09", room_number: "205", room_type: "Deluxe King",
  source: "Website", total: 4450, folio_balance: 0, pending_approval_type: "early_check_in",
} as RecordItem;
const quiet = {
  id: "r4", confirmation_number: "HV-2004", guest_name: "Tan", status: "confirmed",
  check_in: "2026-09-12", check_out: "2026-09-14", room_number: "101", room_type: "Deluxe King",
  source: "Direct", total: 8900, folio_balance: 0,
} as RecordItem;
const closed = {
  id: "r5", confirmation_number: "HV-2005", guest_name: "Sy", status: "checked_out",
  check_in: "2026-08-01", check_out: "2026-08-03", room_number: "103", room_type: "Deluxe King",
  source: "Direct", total: 8900, folio_balance: 0,
} as RecordItem;

const items = [quiet, closed, approvalPending, overdue, arrivalToday];

function renderPanel(overrides: Partial<Parameters<typeof ManagerReservationsPanel>[0]> = {}) {
  const props = {
    items, search: "", setSearch: vi.fn(), viewReservation: vi.fn(), onReviewException: vi.fn(), onScan: null,
    onTellFrontDesk: vi.fn(), onOpenWork: vi.fn(), canOpen: () => true,
    ...overrides,
  };
  render(<ManagerReservationsPanel {...props} />);
  return props;
}
const names = () => Array.from(document.querySelectorAll(".rv-lead strong")).map(node => node.textContent);
const row = (name: string) => screen.getByText(name).closest("article")!;
const open = (name: string) => { fireEvent.click(within(row(name)).getAllByRole("button")[0]); return within(row(name)); };
const tab = (name: RegExp) => screen.getByRole("button", { name });

describe("ManagerReservationsPanel", () => {
  it("opens on the stays that need attention, worst first, and says how many are fine", () => {
    renderPanel();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("3 stays need attention");
    expect(screen.getByText(/The other 1 is on track/)).toBeTruthy();
    expect(tab(/^Needs attention/).getAttribute("aria-pressed")).toBe("true");
    expect(names()[0]).toBe("Cruz");
    expect(names()).toHaveLength(3);
  });

  it("writes the problem as a sentence with its tag", () => {
    renderPanel();
    expect(within(row("Cruz")).getByText("Was due to leave on Sep 6 and has not checked out.")).toBeTruthy();
    expect(within(row("Cruz")).getByText("Overdue checkout")).toBeTruthy();
    expect(within(row("Reyes")).getByText("Arrives today and has no room yet.")).toBeTruthy();
  });

  it("does not call a normal unpaid balance a problem, but shows the amount", () => {
    renderPanel({ items: [{ ...quiet, folio_balance: 6230 } as RecordItem] });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Every stay is on track");
    expect(open("Tan").getByText("₱6,230")).toBeTruthy();
  });

  it("shows one stay's details at a time, and opens the full reservation", () => {
    const props = renderPanel();
    expect(open("Cruz").getByText("HV-2002")).toBeTruthy();
    open("Reyes");
    expect(screen.queryByText("HV-2002")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open reservation" }));
    expect(props.viewReservation).toHaveBeenCalledWith(arrivalToday);
  });

  it("starts a Front Desk note with the problem written in it", () => {
    const props = renderPanel();
    fireEvent.click(open("Cruz").getByRole("button", { name: "Tell Front Desk" }));
    expect(props.onTellFrontDesk).toHaveBeenCalledWith(overdue, "Cruz: Was due to leave on Sep 6 and has not checked out.");
  });

  it("sends a room that is not ready to its cleaning task, not to Front Desk", () => {
    const props = renderPanel({ items: [{ ...arrivalToday, room_number: "305", room_housekeeping: "dirty" } as RecordItem] });
    const card = open("Reyes");
    expect(card.queryByRole("button", { name: "Tell Front Desk" })).toBeNull();
    fireEvent.click(card.getByRole("button", { name: "Open cleaning task" }));
    expect(props.onOpenWork).toHaveBeenCalledWith("housekeeping_tasks", "305");
  });

  it("hides an action the Manager cannot open", () => {
    renderPanel({ canOpen: () => false, onTellFrontDesk: undefined, items: [overdue, { ...arrivalToday, room_number: "305", room_housekeeping: "dirty" } as RecordItem] });
    expect(open("Cruz").queryByRole("button", { name: "Tell Front Desk" })).toBeNull();
    expect(open("Reyes").queryByRole("button", { name: "Open cleaning task" })).toBeNull();
  });

  it("offers Review request only when an approval is waiting", () => {
    const props = renderPanel();
    expect(open("Cruz").queryByRole("button", { name: "Review request" })).toBeNull();
    fireEvent.click(open("Lim").getByRole("button", { name: "Review request" }));
    expect(props.onReviewException).toHaveBeenCalledWith(approvalPending);
    expect(props.viewReservation).not.toHaveBeenCalled();
  });

  it("switches between groups of stays, with finished ones last in All", () => {
    renderPanel();
    fireEvent.click(tab(/^Closed/));
    expect(names()).toEqual(["Sy"]);
    fireEvent.click(tab(/^Upcoming/));
    expect(names()).toEqual(["Tan"]);
    fireEvent.click(tab(/^All/));
    expect(names()).toHaveLength(5);
    expect(names().at(-1)).toBe("Sy");
  });

  it("a search looks through every stay", () => {
    renderPanel({ search: "Tan", items: [quiet, overdue] });
    expect(names()).toContain("Tan");
  });

  it("shows every stay on a quiet day, and an empty group offers the way back", () => {
    renderPanel({ items: [quiet, closed] });
    expect(names()).toEqual(["Tan", "Sy"]);
    fireEvent.click(tab(/^Needs attention/));
    expect(screen.getByText("No stay needs attention")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show all stays" }));
    expect(names()).toHaveLength(2);
  });
});
