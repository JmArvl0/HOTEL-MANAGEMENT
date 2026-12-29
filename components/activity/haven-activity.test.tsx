// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { activityDefaults, activityPage, activityWindow, type ActivitySource } from "@/lib/activity";
import { HavenDatePickers } from "@/components/ui/haven-date-pickers";
import { HavenActivity } from "./haven-activity";

const now = new Date("2026-12-21T04:00:00Z");
const events: ActivitySource[] = [
  ["admin_create_user", "user_account", "u-9"], ["account_recovery_completed", "user_account", "u-2"],
  ["admin_create_user", "room", "rm-8"],
].map(([action, entity_type, entity_id], i) => ({
  id: String(i + 1), user_id: "a", created_at: new Date(+now - [1, 48, 72][i] * 3600000).toISOString(),
  actor: { name: "Team member", role: "admin" }, action, entity_type, entity_id,
}));
function show(rows = events, role: "admin" | "owner" = "admin") {
  const flags = { status: 200 };
  const request = vi.fn(async (url: string) => {
    if (flags.status !== 200) return Response.json({ error: "Unavailable" }, { status: flags.status });
    const params = new URL(url, "http://localhost").searchParams;
    const query = { ...activityDefaults, ...Object.fromEntries(params), page: Number(params.get("page")) };
    const page = activityPage(rows, role, params.get("section") === "security" ? "security" : "audit",
      query, activityWindow(query, "Asia/Manila", now)!);
    return Response.json({ data: { ...page, rows: page.rows.map(row => ({ ...row, changes: [
      { field: "Role", before: "guest", after: "manager" },
    ], reason: "Duty change", address: "192.0.2.9" })) } });
  });
  vi.stubGlobal("fetch", request);
  const view = (value: "audit" | "security") => <HavenActivity role={role} view={value} onView={next => root.rerender(view(next))} />;
  const root = render(view("audit"));
  return { flags, request };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
const list = () => within(screen.getByRole("region", { name: "Event list" })).getAllByRole("button")
  .filter(item => item.classList.contains("ha-event"));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Haven Activity", () => {
  it("shows the full scope and filters by action, entity, record and search before clearing", async () => {
    show();
    await screen.findByRole("heading", { name: "Audit Logs" });
    await click("7 days");
    await screen.findByText("Showing 3 of 3 events");
    expect(screen.getByText(/1 in the last 24 hours · 2 action types/)).toBeTruthy();
    const summary = screen.getByRole("group", { name: "Audit summary" });
    expect(within(summary).getByText("All events").nextElementSibling?.textContent).toBe("3");
    const search = screen.getByLabelText("Search events");
    await click("Filters");
    expect(search.compareDocumentPosition(button("Filter by action")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const choose = async (field: string, name: string) => {
      await click("Filter by " + field);
      fireEvent.click(await screen.findByRole("option", { name }));
    };
    await choose("action", "Admin create user");
    await waitFor(() => expect(list()).toHaveLength(2));
    await choose("action", "All actions");
    await waitFor(() => expect(list()).toHaveLength(3));
    await choose("entity", "Room");
    await waitFor(() => expect(list()).toHaveLength(1));
    await click("Clear filters");
    await waitFor(() => expect(list()).toHaveLength(3));
    fireEvent.change(search, { target: { value: "u-2" } });
    await screen.findByText("No events match these filters");
    fireEvent.change(search, { target: { value: "rm-8" } });
    await waitFor(() => expect(list()).toHaveLength(1));
    expect(screen.getByText("Room rm-8")).toBeTruthy();
    fireEvent.change(search, { target: { value: "nothing" } });
    await screen.findByText("No events match these filters");
    await click("Clear filters");
    await waitFor(() => expect(list()).toHaveLength(3));
  });

  it("uses a distinct security request, interactive cards, chart intervals and a read-only dialog", async () => {
    const { request } = show([{ ...events[0], action: "otp_verification_failed" }, { ...events[0], id: "5", action: "admin_create_room" }]);
    await click("Security events");
    await screen.findByRole("button", { name: "Security events", pressed: true });
    await screen.findByRole("group", { name: "Audit summary" });
    expect(screen.getByRole("group", { name: "Audit summary" })).toBeTruthy();
    expect(request.mock.calls.some(([path]) => path.includes("section=security"))).toBe(true);
    await click(/Failed sign-ins/);
    await click("Chart");
    await waitFor(() => expect(button(/Failed sign-ins/).getAttribute("aria-pressed")).toBe("true"));
    await click(/· 1 event$/);
    await screen.findByText("All intervals");
    await click("View event details");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("otp_verification_failed")).toBeTruthy();
    expect(within(dialog).queryByText("192.0.2.9")).toBeNull();
    expect(within(dialog).getByText("Duty change")).toBeTruthy();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    await click("Done");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens Custom without a modal, previews dates locally and applies only a valid inclusive range", async () => {
    const { request } = show();
    render(<HavenDatePickers />);
    await click("Chart");
    await click("Custom");
    expect(screen.getByRole("dialog", { name: "Activity period" }).getAttribute("aria-modal")).not.toBe("true");
    expect(screen.getByRole("region", { name: "Activity timeline" })).toBeTruthy();
    const range = within(screen.getByRole("form", { name: "Custom activity dates" }));
    await click("Type dates");
    const from = range.getByLabelText("From");
    fireEvent.click(from);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    const calls = request.mock.calls.length;
    fireEvent.change(from, { target: { value: "2026-11-20" } });
    expect((button("Apply dates") as HTMLButtonElement).disabled).toBe(true);
    expect(range.getByText(/Choose up to 31 days/)).toBeTruthy();
    fireEvent.change(from, { target: { value: "2026-11-21" } });
    expect(range.getByText("31 days selected")).toBeTruthy();
    fireEvent.keyDown(from, { key: "Escape" });
    expect(button("Custom").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button("Custom"));
    await click("Custom");
    await click("Previous month");
    await click("Next month");
    expect((button(/December 22, 2026/) as HTMLButtonElement).disabled).toBe(true);
    await click(/December 21, 2026/);
    await click(/December 19, 2026/);
    expect(button(/December 20, 2026/).classList.contains("in-range")).toBe(true);
    expect(screen.getByText("3 days selected")).toBeTruthy();
    expect(request.mock.calls).toHaveLength(calls);
    await click("Apply dates");
    await screen.findByText("Showing 2 of 2 events");
    expect(request.mock.calls.at(-1)?.[0]).toContain("from=2026-12-19&to=2026-12-21");
    expect(screen.queryByRole("form", { name: "Custom activity dates" })).toBeNull();
    await click("Custom");
    await click("Today");
    expect(screen.getByText("1 day selected")).toBeTruthy();
    await click("Cancel");
    expect(request.mock.calls).toHaveLength(calls + 1);
  });

  it("offers a single month, limits the second click to 31 days and supports a cross-month range", async () => {
    const { request } = show();
    await click("Custom");
    await click(/December 21, 2026/);
    await click("Previous month");
    expect((button(/November 20, 2026/) as HTMLButtonElement).disabled).toBe(true);
    expect((button("Previous month") as HTMLButtonElement).disabled).toBe(true);
    await click(/November 21, 2026/);
    expect(screen.getByText("31 days selected")).toBeTruthy();
    await click("Apply dates");
    await waitFor(() => expect(request.mock.calls.at(-1)?.[0]).toContain("from=2026-11-21&to=2026-12-21"));
  });

  it("switches graph views locally, reveals overlaps and drills into the selected category", async () => {
    const { request } = show([{ ...events[0], action: "auth_login_failed" },
      { ...events[0], id: "2" }, { ...events[0], id: "3", action: "admin_create_room" }]);
    await click("Chart");
    const plot = await screen.findByRole("group", { name: "Filter by interval" });
    const key = within(screen.getByRole("group", { name: "Show or hide chart lines" }));
    const calls = request.mock.calls.length;
    expect(button("Breakdown").getAttribute("aria-pressed")).toBe("true");
    expect(plot.querySelectorAll("path")).toHaveLength(3);
    const hide = key.getByRole("button", { name: /Authentication/ });
    fireEvent.mouseEnter(hide);
    expect(plot.querySelectorAll("path[data-muted=true]")).toHaveLength(2);
    fireEvent.click(hide);
    expect(plot.querySelectorAll("path")).toHaveLength(2);
    fireEvent.click(hide);
    await click("Total activity");
    expect(plot.querySelectorAll("path")).toHaveLength(1);
    await click("Breakdown");
    const column = within(plot).getByRole("button", { name: /3 events$/ });
    expect(document.getElementById(column.getAttribute("aria-describedby")!)?.textContent)
      .toContain("Authentication 1, Account access 1, Operations 1");
    fireEvent.mouseEnter(column);
    const details = within(screen.getByRole("group", { name: "Interval details" }));
    expect(details.getByText("Authentication")).toBeTruthy();
    expect(request.mock.calls).toHaveLength(calls);
    fireEvent.click(column.querySelector("i")!);
    await screen.findByText("All intervals");
    expect(list()).toHaveLength(3);
    fireEvent.click(details.getByRole("button", { name: /Authentication/ }));
    await waitFor(() => expect(list()).toHaveLength(1));
    expect(screen.getByText("Failed attempt")).toBeTruthy();
    expect(request.mock.calls.at(-1)?.[0]).toContain("category=Authentication");
    expect(request.mock.calls.at(-1)?.[0]).toContain("interval=11");
  });

  it("compares the leading category and changes metrics without another read", async () => {
    const { request } = show();
    await click("Chart");
    await click("Compare");
    const selector = await screen.findByRole("button", { name: "Compare metric" });
    expect(selector.textContent).toContain("Account access");
    await screen.findByText("Previous 24 hours · 0 events");
    const calls = request.mock.calls.length;
    fireEvent.click(selector);
    fireEvent.click(await screen.findByRole("option", { name: "Recovery" }));
    await screen.findByText("Previous 24 hours · 1 event");
    expect(request.mock.calls).toHaveLength(calls);
    expect(screen.getByRole("group", { name: "Filter by interval" }).querySelectorAll("path")).toHaveLength(2);
    expect(list()).toHaveLength(1);
  });

  it("opens the chart at peak activity and lets keyboard users inspect intervals without a read", async () => {
    const { request } = show();
    await click("Timeline");
    const plot = await screen.findByRole("group", { name: "Filter by interval" });
    const calls = request.mock.calls.length;
    expect(screen.getByText(/^Peak ·/)).toBeTruthy();
    const columns = within(plot).getAllByRole("button");
    const peak = columns.at(-1)!;
    expect(columns.filter(column => column.tabIndex === 0)).toEqual([peak]);
    fireEvent.keyDown(peak, { key: "Home" });
    expect(document.activeElement).toBe(columns[0]);
    fireEvent.keyDown(columns[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(columns[1]);
    fireEvent.keyDown(columns[1], { key: "End" });
    expect(document.activeElement).toBe(peak);
    await click("Total activity");
    await click("Desk");
    expect(screen.queryByRole("region", { name: "Activity timeline" })).toBeNull();
    await click("Chart");
    expect(button("Total activity").getAttribute("aria-pressed")).toBe("true");
    expect(request.mock.calls).toHaveLength(calls);
  });

  it("compares only on demand and keeps the selected interval and current totals", async () => {
    const { request } = show();
    await click("Chart");
    await click(/· 1 event$/);
    await screen.findByText("All intervals");
    expect(request.mock.calls.every(([path]) => !path.includes("compare=previous"))).toBe(true);
    await click("Total activity");
    await click("Compare");
    await screen.findByText("Previous 24 hours · 1 event");
    expect(button("Compare").getAttribute("aria-pressed")).toBe("true");
    expect(button("All intervals")).toBeTruthy();
    expect(list()).toHaveLength(1);
    await click("Compare");
    await waitFor(() => expect(screen.queryByText(/Previous 24 hours/)).toBeNull());
  });

  it("browses multiple pages from details and hides the selection on denied reads", async () => {
    const { flags } = show(Array.from({ length: 6 }, (_, i) => ({ ...events[0], id: String(i + 1) })));
    await screen.findByText(/Showing 1–5 of 6 events/);
    await click("Next page of events");
    await screen.findByText(/Showing 6–6 of 6 events/);
    await click("View event details");
    await screen.findByText("#6");
    await click("Previous event");
    await screen.findByText("#5");
    await click("Done");
    expect(screen.getByRole("table", { name: "Recorded changes" })).toBeTruthy();
    flags.status = 503;
    await click("Refresh");
    await screen.findByRole("alert");
    expect(screen.queryByRole("article", { name: "Selected event" })).toBeNull();
    flags.status = 403;
    await click("Try again");
    await screen.findByText("Activity access unavailable.");
    expect(screen.queryByRole("group", { name: "Audit summary" })).toBeNull();
  });

  it("keeps the Owner selection and filters while changing layouts and shows the permitted IP only in details", async () => {
    const { request } = show(events, "owner");
    await screen.findByRole("heading", { name: "System Audit" });
    await click("7 days");
    await screen.findByText("Showing 3 of 3 events");
    expect(button("Desk").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("region", { name: "Activity timeline" })).toBeNull();
    const calls = request.mock.calls.length;
    await click("Timeline");
    expect(screen.getByRole("region", { name: "Activity timeline" })).toBeTruthy();
    expect(screen.queryByRole("article", { name: "Selected event" })).toBeNull();
    fireEvent.click(list()[2]);
    expect(list()[2].getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Room rm-8")).toBeTruthy();
    expect(screen.queryByText("192.0.2.9")).toBeNull();
    await click("View event details");
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByText("Technical details"));
    expect(dialog.getByText("192.0.2.9")).toBeTruthy();
    expect(dialog.getByText("#3")).toBeTruthy();
    await click("Done");
    await click("Desk");
    expect(button("7 days").getAttribute("aria-pressed")).toBe("true");
    expect(list()[2].getAttribute("aria-current")).toBe("true");
    expect(request.mock.calls).toHaveLength(calls);
    expect(request.mock.calls.every(([path]) => path.startsWith("/api/owner/data?"))).toBe(true);
  });
});
