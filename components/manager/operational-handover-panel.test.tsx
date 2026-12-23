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
  it("pins a linked record on a later page and keeps the selected task on refresh", async () => {
    const rows = Array.from({ length: 9 }, (_, i) => record(String(i)));
    setup(rows);
    const onOpenSource = vi.fn();
    show({ focusId: "7", onOpenSource });
    expect((await active()).id).toBe("cash-follow-up-7");
    expect(button(/Open Cash shift · CS-7/).getAttribute("aria-current")).toBe("true");
    fireEvent.click(button("Open source"));
    expect(onOpenSource).toHaveBeenCalledWith("cash_shift", "CS-7");
    fireEvent.click(button("Next handover"));
    rows.unshift(record("latest"));
    fireEvent.click(button("Refresh handovers"));
    await waitFor(() => expect(button(/Open Cash shift · CS-8/).getAttribute("aria-current")).toBe("true"));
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
    fireEvent.click(await screen.findByRole("button", { name: "Record resolution" }));
    const submit = button("Resolve follow-up") as HTMLButtonElement;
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
    const recipient = form.getByRole("combobox", { name: "Receiving staff" });
    fireEvent.change(recipient, { target: { value: "Ben" } });
    fireEvent.keyDown(recipient, { key: "ArrowDown" });
    fireEvent.keyDown(recipient, { key: "Enter" });
    fireEvent.click(button("Create handover"));
    await form.findByRole("alert");
    expect((form.getByLabelText("What needs attention?") as HTMLTextAreaElement).value).toBe("Count slipped");
    flags.writeError = false;
    fireEvent.click(button("Create handover"));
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
    fireEvent.focus(form.getByRole("combobox", { name: "Source record reference" }));
    fireEvent.click(await form.findByRole("option", { name: /Extra towels/ }));
    fireEvent.focus(form.getByRole("combobox", { name: "Receiving staff" }));
    expect(form.getByRole("option", { name: /Lia Lee/ })).toBeTruthy();
    expect(form.queryByRole("option", { name: /Jo Tan/ })).toBeNull();
  });

  it("recovers from a missing link by searching the permitted inbox", async () => {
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
    fireEvent.change(screen.getByLabelText("Source type"), { target: { value: "reservation" } });
    await waitFor(() => expect(screen.getByText(/Choose a suggestion/)).toBeTruthy());
    const source = screen.getByRole("combobox", { name: "Source record reference" });
    fireEvent.change(source, { target: { value: "HVN-2026" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Receiving staff" }), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("option", { name: /Ana Reyes/ }));
    fireEvent.change(screen.getByLabelText("What needs attention?"), { target: { value: "Late arrival" } });
    expect((button("Create handover") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(source, { target: { value: "hvn-2026-aaa" } });
    fireEvent.click(button("Create handover"));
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
    fireEvent.change(screen.getByRole("combobox", { name: "Source record reference" }), { target: { value: "towels" } });
    fireEvent.click(await screen.findByRole("option", { name: /Extra towels/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Receiving staff" }), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("option", { name: /Ana Reyes/ }));
    fireEvent.change(screen.getByLabelText("What needs attention?"), { target: { value: "Confirm delivery" } });
    fireEvent.click(button("Create handover"));
    await screen.findByText("Handover created.");
    expect(writes[0]).toMatchObject({ sourceId: "REQ-111", followUpId: "ana", summary: "Confirm delivery" });
  });
});
