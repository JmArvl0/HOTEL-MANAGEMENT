// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HavenAction, ProblemReport } from "@/lib/ai/actions";
import { AI_SAVED_EVENT } from "@/lib/client-errors";
import { ActionButtons, ReportCard } from "./confirm-action";

let sent: { url: string; body: Record<string, unknown> }[], reply: () => Response;
beforeEach(() => {
  sent = []; reply = () => Response.json({ data: {} });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)) }); return reply(); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const start: HavenAction = { kind: "task-start", id: "t1", label: "Start cleaning room 203", effect: "The room shows as being cleaned by you." };

it("changes nothing until the person confirms, then tells the page", async () => {
  const saved = vi.fn(); window.addEventListener(AI_SAVED_EVENT, saved);
  render(<ActionButtons actions={[start]} />);
  press("Start cleaning room 203");
  expect(screen.getByText(start.effect)).toBeTruthy();
  press("Cancel");
  expect(sent).toEqual([]);
  press("Start cleaning room 203"); press("Confirm");
  expect((await screen.findByRole("status")).textContent).toContain("Started.");
  expect(sent).toEqual([{ url: "/api/housekeeping/tasks/t1/start", body: {} }]);
  expect(saved).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Start cleaning room 203" })).toBeNull();
  window.removeEventListener(AI_SAVED_EVENT, saved);
});

it("shows what the guest asked for when the label alone is not clear", () => {
  render(<ActionButtons actions={[{ ...start, shown: "Start: Early check-in" }, { ...start, id: "t2", shown: "Start: Flowers" }]} />);
  press("Start: Flowers");
  expect(screen.getByText("Start: Flowers?")).toBeTruthy();
});

it("needs a reason for a rate, and removes both choices after one is made", async () => {
  const rate = (kind: HavenAction["kind"], label: string): HavenAction => ({ kind, id: "p1", label, effect: "New bookings will pay it." });
  render(<ActionButtons actions={[rate("nightly-approve", "Approve ₱5,300"), rate("nightly-decline", "Decline ₱5,300")]} />);
  press("Approve ₱5,300");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirm" }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: " Holiday demand " } });
  press("Confirm");
  await screen.findByRole("status");
  expect(sent).toEqual([{ url: "/api/catalog/rate-plans/p1/review", body: { decision: "approve", reason: "Holiday demand" } }]);
  expect(screen.queryByRole("button", { name: "Decline ₱5,300" })).toBeNull();
});

it("keeps the step open when it was refused, and does not send it twice when the result is unknown", async () => {
  reply = () => Response.json({ error: "This task has already been started." }, { status: 409 });
  render(<ActionButtons actions={[start]} />);
  press("Start cleaning room 203"); press("Confirm");
  expect((await screen.findByRole("alert")).textContent).toBe("This task has already been started.");
  reply = () => { throw new Error("offline"); };
  press("Confirm");
  await screen.findByRole("button", { name: "Close" });
  expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
});

it("sends the report the person corrected, with one key for every try", async () => {
  const report: ProblemReport = { via: "room", id: "room-1", room: "203", problem: "Aircon is broken", priority: null };
  reply = () => Response.json({ error: "Unable to create the work order." }, { status: 409 });
  render(<ReportCard report={report} />);
  fireEvent.change(screen.getByLabelText("What is wrong"), { target: { value: "Aircon leaks on the bed" } });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Send report" }).disabled).toBe(false);
  expect(screen.queryByRole("radio")).toBeNull();
  fireEvent.change(screen.getByLabelText("What is wrong"), { target: { value: "Aircon leaking, water is spreading" } });
  expect(screen.getByText(/blocks the room/)).toBeTruthy();
  press("Send report");
  await screen.findByRole("alert");
  reply = () => Response.json({ data: { id: "w1" } }, { status: 201 });
  press("Send report");
  expect((await screen.findByRole("status")).textContent).toContain("Reported.");
  expect(sent[1].url).toBe("/api/maintenance/orders");
  expect(sent[1].body).toMatchObject({ roomId: "room-1", description: "Aircon leaking, water is spreading", priority: "urgent" });
  expect(sent[0].body.idempotencyKey).toBe(sent[1].body.idempotencyKey);
});
