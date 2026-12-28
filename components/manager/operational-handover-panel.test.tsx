// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ShiftHandover } from "@/lib/operations";
import OperationalHandoverPanel from "./operational-handover-panel";

const staff = [
  { id: "ana", name: "Ana Reyes", role: "front_desk" },
  { id: "ben", name: "Ben Tan", role: "front_desk" },
];
const time = "2026-12-20T00:50:00Z";
function record(id: string, changes: Partial<ShiftHandover> = {}): ShiftHandover {
  return {
    id, department: "front_desk", source_type: "cash_shift", source_id: "CS-" + id,
    summary: "Confirm drawer " + id, follow_up_user_id: "ana", submitted_by: "ben",
    submitted_at: time, acknowledged_at: null, resolved_at: null, version: 1, resolution: null, ...changes,
  };
}
function setup(handovers: ShiftHandover[], people = staff) {
  const writes: Record<string, unknown>[] = [];
  const flags = { readError: false, writeError: false };
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("?source=")) return Response.json({ data: [{ id: "REQ-111", label: "Extra towels", department: "housekeeping" }] });
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      writes.push(body);
      if (flags.writeError) return Response.json({ error: "Unavailable" }, { status: 503 });
      if (body.action === "handover") handovers.unshift(record(body.id, { summary: body.summary, source_id: body.sourceId, source_type: body.sourceType, follow_up_user_id: body.followUpId }));
      else {
        const row = handovers.find(row => row.id === body.id)!;
        row.version++;
        if (body.action === "acknowledge") row.acknowledged_at = time;
        else { row.resolved_at = time; row.resolution = body.note; }
      }
      return Response.json({ data: body.id });
    }
    if (flags.readError) return Response.json({ error: "Unavailable" }, { status: 503 });
    return Response.json({ data: { staff: people, handovers } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, flags, writes };
}
const show = (props: Partial<React.ComponentProps<typeof OperationalHandoverPanel>> = {}) =>
  render(<OperationalHandoverPanel actorId="ana" role="front_desk" {...props} />);
const active = () => screen.findByRole("region", { name: "Shift follow-up" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Operational handover", () => {
  it("pins a linked record on a later queue page and keeps the selected task on refresh", async () => {
    const rows = Array.from({ length: 9 }, (_, i) => record(String(i)));
    setup(rows);
    const onOpenSource = vi.fn();
    show({ focusId: "7", onOpenSource });
    expect((await active()).id).toBe("cash-follow-up-7");
    fireEvent.click(button("View all"));
    expect(button(/Open Cash shift · CS-7/).getAttribute("aria-current")).toBe("true");
    fireEvent.click(button("Close"));
    fireEvent.click(button("Open source"));
    fireEvent.click(button("View record"));
    expect(onOpenSource).toHaveBeenCalledWith("cash_shift", "CS-7");
    fireEvent.click(button("Next handover"));
    rows.unshift(record("latest"));
    fireEvent.click(button("Refresh handovers"));
    await waitFor(() => expect((button("Refresh handovers") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button("View all"));
    expect(button(/Open Cash shift · CS-8/).getAttribute("aria-current")).toBe("true");
    fireEvent.click(button("Close"));
    expect((await active()).id).toBe("cash-follow-up-8");
  });

  it("explains missing linked records and offers only permitted actions for another cashier", async () => {
    setup([record("B", { follow_up_user_id: "ben" })]);
    show({ focusId: "missing", onOpenSource: vi.fn() });
    await screen.findByText("Linked handover unavailable");
    expect(screen.queryByRole("region", { name: "Shift follow-up" })).toBeNull();
    fireEvent.click(button("Show unresolved handovers"));
    expect(within(await active()).getByRole("button", { name: "Open source" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Acknowledge" })).toBeNull();
  });

  it("keeps manager actions versioned, separates receipt and resolution and shows the recorded note", async () => {
    const { writes } = setup([record("A", { follow_up_user_id: "ben" })]);
    show({ actorId: "manager", role: "manager" });
    await active();
    fireEvent.click(button("Acknowledge"));
    expect(writes).toHaveLength(0);
    expect(screen.getByText(/Ben Tan stays assigned/)).toBeTruthy();
    fireEvent.click(button("Confirm receipt"));
    fireEvent.click(await screen.findByRole("button", { name: "Record resolution" }));
    const submit = button("Mark as resolved") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Resolution note"), { target: { value: "Slip checked" } });
    fireEvent.click(submit);
    await screen.findByText("Follow-up resolved.");
    expect(writes).toEqual([{ action: "acknowledge", id: "A", version: 1 }, { action: "resolve", id: "A", version: 2, note: "Slip checked" }]);
    fireEvent.click(button(/^Resolved/));
    expect(within(await active()).getByText("Slip checked")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Record resolution" })).toBeNull();
  });

  it("offers retry instead of confirming an empty queue after a failed refresh", async () => {
    const { flags } = setup([]);
    show();
    await screen.findByText("No unresolved handovers");
    flags.readError = true;
    fireEvent.click(button("Refresh handovers"));
    await screen.findByRole("alert");
    expect(screen.queryByRole("heading", { name: "No unresolved handovers" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Handover queues" })).toBeNull();
    flags.readError = false;
    fireEvent.click(button("Retry handovers"));
    await screen.findByRole("heading", { name: "No unresolved handovers" });
  });

  it("prefills a fixed cash shift, keeps a failed draft and reuses its retry ID", async () => {
    const { flags, writes } = setup([]);
    flags.writeError = true;
    show({ initialSource: { type: "cash_shift", id: "CS-12", summary: "Count slipped" } });
    const form = within(await screen.findByRole("dialog"));
    expect(form.getByText("CS-12")).toBeTruthy();
    const recipient = form.getByRole("combobox", { name: "Who should do it?" });
    fireEvent.change(recipient, { target: { value: "Ben" } });
    fireEvent.keyDown(recipient, { key: "ArrowDown" });
    fireEvent.keyDown(recipient, { key: "Enter" });
    fireEvent.click(button("Review handover"));
    expect(form.getByText("Count slipped")).toBeTruthy();
    expect(writes).toHaveLength(0);
    fireEvent.click(button("Send handover"));
    await form.findByRole("alert");
    fireEvent.click(button("Edit"));
    expect((form.getByLabelText("What needs attention?") as HTMLTextAreaElement).value).toBe("Count slipped");
    flags.writeError = false;
    fireEvent.click(button("Review handover"));
    fireEvent.click(button("Send handover"));
    await screen.findByText("Handover created.");
    expect(writes[0]).toEqual(writes[1]);
    expect(writes[0]).toMatchObject({ sourceType: "cash_shift", sourceId: "CS-12", followUpId: "ben" });
    expect((await active()).id).toBe("cash-follow-up-" + writes[0].id);
  });

  it("limits receiving departments for a manager and keeps cash creation with Front Desk", async () => {
    setup([record("A", { follow_up_user_id: "ben" })], [
      ...staff, { id: "lia", name: "Lia Lee", role: "housekeeping" }, { id: "jo", name: "Jo Tan", role: "maintenance" },
    ]);
    show({ role: "manager" });
    expect(within(await active()).getByRole("button", { name: "Acknowledge" })).toBeTruthy();
    fireEvent.click(button("New handover"));
    const form = within(await screen.findByRole("dialog"));
    expect(form.queryByRole("option", { name: "Cash shift" })).toBeNull();
    fireEvent.focus(form.getByRole("combobox", { name: "Which record?" }));
    fireEvent.click(await form.findByRole("option", { name: /Extra towels/ }));
    fireEvent.focus(form.getByRole("combobox", { name: "Who should do it?" }));
    expect(form.getByRole("option", { name: /Lia Lee/ })).toBeTruthy();
    expect(form.queryByRole("option", { name: /Jo Tan/ })).toBeNull();
  });

  it("recovers from a missing link by searching the permitted queue", async () => {
    setup([record("first"), record("right")]);
    show({ focusId: "missing" });
    await screen.findByText("Linked handover unavailable");
    fireEvent.change(screen.getByLabelText("Search handovers"), { target: { value: "CS-right" } });
    expect((await active()).id).toBe("cash-follow-up-right");
    expect(button(/^Assigned to me/).textContent).toContain("2");
  });

  it("accepts a full confirmation number typed without picking the suggestion", async () => {
    const { fetch, writes } = setup([]);
    const read = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (url, init) => url.includes("?source=reservation")
      ? Response.json({ data: [{ id: "RSV-1", label: "HVN-2026-AAA" }, { id: "RSV-2", label: "HVN-2026-AAAB" }] }) : read(url, init));
    show();
    await screen.findByText("No unresolved handovers");
    fireEvent.click(button("New handover"));
    fireEvent.change(screen.getByRole("combobox", { name: "Source" }), { target: { value: "reservation" } });
    await waitFor(() => expect(screen.getByText(/Choose a suggestion/)).toBeTruthy());
    const source = screen.getByRole("combobox", { name: "Which record?" });
    fireEvent.change(source, { target: { value: "HVN-2026" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Who should do it?" }), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("option", { name: /Ana Reyes/ }));
    fireEvent.change(screen.getByLabelText("What needs attention?"), { target: { value: "Late arrival" } });
    expect((button("Review handover") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(source, { target: { value: "hvn-2026-aaa" } });
    fireEvent.click(button("Review handover"));
    fireEvent.click(button("Send handover"));
    await screen.findByText("Handover created.");
    expect(writes[0]).toMatchObject({ sourceType: "reservation", sourceId: "RSV-1" });
  });

  it("searches staff and references locally, then creates with the selected record ID", async () => {
    const { fetch, writes } = setup([record("A"), record("B", { follow_up_user_id: "ben", submitted_by: "ana" })]);
    show();
    await active();
    const search = screen.getByLabelText("Search handovers");
    fireEvent.change(search, { target: { value: "CS-B" } });
    await waitFor(async () => expect((await active()).id).toBe("cash-follow-up-B"));
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(button("New handover"));
    fireEvent.change(screen.getByRole("combobox", { name: "Which record?" }), { target: { value: "towels" } });
    fireEvent.click(await screen.findByRole("option", { name: /Extra towels/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Who should do it?" }), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("option", { name: /Ana Reyes/ }));
    fireEvent.change(screen.getByLabelText("What needs attention?"), { target: { value: "Confirm delivery" } });
    fireEvent.click(button("Review handover"));
    fireEvent.click(button("Send handover"));
    await screen.findByText("Handover created.");
    expect(writes[0]).toMatchObject({ sourceId: "REQ-111", followUpId: "ana", summary: "Confirm delivery" });
  });

  it("keeps the next three in scope and opens a searchable queue without extra reads", async () => {
    const { fetch } = setup(Array.from({ length: 12 }, (_, i) => record(String(i))));
    show();
    await active();
    expect(within(screen.getByRole("region", { name: "Up next" })).getAllByRole("button", { name: /Open Cash shift/ })).toHaveLength(3);
    fireEvent.click(button("View all"));
    const dialog = within(screen.getByRole("dialog", { name: "Handover queue" }));
    expect(dialog.getAllByRole("button", { name: /Open Cash shift/ })).toHaveLength(6);
    fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "CS-11" } });
    fireEvent.click(dialog.getByRole("button", { name: /Open Cash shift · CS-11/ }));
    expect((await active()).id).toBe("cash-follow-up-11");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("orders equal-priority work oldest first, then shows real history and manager filters", async () => {
    setup([record("new", { department: "maintenance" }), record("old", { submitted_at: "2026-12-19T03:00:00Z" })]);
    show({ role: "manager" });
    expect((await active()).id).toBe("cash-follow-up-old");
    fireEvent.click(button("History"));
    const timeline = within(screen.getByRole("list", { name: "Handover timeline" }));
    expect(timeline.getByText("Submitted")).toBeTruthy();
    expect(timeline.getByText("Awaiting acknowledgement")).toBeTruthy();
    expect(timeline.getByText("Awaiting resolution")).toBeTruthy();
    fireEvent.click(button("Close"));
    fireEvent.click(button("Filters"));
    fireEvent.change(screen.getByRole("combobox", { name: "Department" }), { target: { value: "maintenance" } });
    fireEvent.click(button("Apply filters"));
    expect((await active()).id).toBe("cash-follow-up-new");
    expect(button(/^Unresolved/).textContent).toContain("2");
  });

  it("shows the oldest submission first in Resolved even when the feed is newest first", async () => {
    setup([
      record("new", { acknowledged_at: time, resolved_at: time }),
      record("old", { submitted_at: "2026-12-17T03:00:00Z", acknowledged_at: time, resolved_at: time }),
    ]);
    show();
    fireEvent.click(await screen.findByRole("button", { name: /^Resolved/ }));
    expect((await active()).id).toBe("cash-follow-up-old");
  });

  it.each(["housekeeping", "maintenance"] as const)("keeps %s in the authorized team and guards a draft", async role => {
    const { writes } = setup([record("team", { department: role, source_type: role })], [{ id: "ana", name: "Ana Reyes", role }]);
    show({ role });
    await active();
    fireEvent.click(button("Filters"));
    expect(screen.queryByRole("combobox", { name: "Department" })).toBeNull();
    fireEvent.click(button("Close dialog"));
    fireEvent.click(button("Open source"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "New handover" }));
    expect(screen.getByText("CS-team")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What needs attention?"), { target: { value: "Follow up after lunch" } });
    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Keep editing"));
    expect((screen.getByLabelText("What needs attention?") as HTMLTextAreaElement).value).toBe("Follow up after lunch");
    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Discard"));
    expect(writes).toHaveLength(0);
  });

  it("keeps restricted sources private and excludes unsupported roles without fetching", async () => {
    const { fetch } = setup([record("team", { source_type: "maintenance" })]);
    const owner = show({ role: "owner" });
    expect(fetch).not.toHaveBeenCalled();
    owner.unmount();
    show({ onOpenSource: vi.fn() });
    await active();
    fireEvent.click(button("Open source"));
    expect(screen.getByText(/outside your access/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "View record" })).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
