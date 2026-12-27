// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useActionDialogs, type AskFormOptions } from "@/components/ui/action-dialogs";
import { finishedChecklist } from "@/lib/room-checklist";
import {
  acceptTaskForm, completeTaskForm, completionPayload, handoverForm,
  inspectRoomForm, priorityForm, problemReportForm, serviceForm,
} from "./housekeeping-forms";

const task = { id: "task-1", room_number: "304", task_type: "checkout_cleaning", status: "in_progress" };
afterEach(cleanup);

function show(options: AskFormOptions) {
  const saved = vi.fn();
  function Example() {
    const dialogs = useActionDialogs();
    return <><button onClick={() => void dialogs.askForm(options).then(saved)}>Open</button>{dialogs.view}</>;
  }
  render(<Example />);
  fireEvent.click(screen.getByText("Open"));
  expect(screen.getByRole("dialog").textContent).toContain("Room 304");
  return saved;
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("keeps the draft, requires all four checks and a damage answer, then submits the real checklist keys", async () => {
  const saved = show(completeTaskForm(task, { bed_and_linen: true, bathroom: true }));
  const checks = screen.getAllByRole("checkbox") as HTMLInputElement[];
  expect(checks.map(box => box.checked)).toEqual([true, true, false, false]);
  press("Confirm cleaning");
  expect(saved).not.toHaveBeenCalled();
  expect(screen.getByText("Choose yes or no.")).toBeTruthy();
  for (const box of checks.slice(2)) fireEvent.click(box);
  fireEvent.click(screen.getByRole("radio", { name: "Yes" }));
  press("Confirm cleaning");
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(completionPayload(task, saved.mock.calls[0][0])).toEqual({ ...finishedChecklist(true), notes: "" });
});

it("keeps delivery confirmation independent of cleaning and damage", async () => {
  const delivery = { ...task, task_type: "guest_request" };
  const saved = show(completeTaskForm(delivery));
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
  press("Complete request");
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(completionPayload(delivery, saved.mock.calls[0][0])).toEqual({ checklist: {}, notes: "" });
});

it("does not allow a pass under a maintenance hold and requires a reclean reason", async () => {
  const saved = show(inspectRoomForm({ ...task, maintenance_blocked: true }, "failed"));
  expect((screen.getByRole("radio", { name: "Pass" }) as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByRole("radio", { name: "Reclean" }) as HTMLInputElement).checked).toBe(true);
  press("Send for reclean");
  expect(screen.getByText("Add a reason.")).toBeTruthy();
  expect(saved).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Check the mirrors" } });
  press("Send for reclean");
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ result: "failed", reason: "Check the mirrors" }));
});

it("prefills the pass choice without submitting on open", async () => {
  const saved = show(inspectRoomForm(task, "passed"));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(saved).not.toHaveBeenCalled();
  press("Pass inspection");
  await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.objectContaining({ result: "passed" })));
});

it.each(["assign", "start"] as const)("confirms %s with room context before accepting", async action => {
  const saved = show(acceptTaskForm(task, action));
  expect(saved).not.toHaveBeenCalled();
  press(action === "start" ? "Start cleaning" : "Claim task");
  await waitFor(() => expect(saved).toHaveBeenCalledWith({}));
});

it("distinguishes a follow-up damage report from an independent repair", async () => {
  const saved = show(problemReportForm(task, true));
  press("Report and finish");
  expect(saved).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox", { name: /What needs repair/ }), { target: { value: "Dripping tap" } });
  fireEvent.click(screen.getByRole("radio", { name: "High" }));
  press("Report and finish");
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ category: "General", description: "Dripping tap", priority: "high" }));
});

it("keeps an in-progress reassignment and its note open if the server rejects it", async () => {
  const save = vi.fn(async () => "The task changed.");
  const saved = show({ ...handoverForm(task, false, [{ id: "ben", name: "Ben" }], false), submit: save });
  expect(screen.getByText(/repeat every check/)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Ben" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Shift ended" } });
  press("Reassign");
  expect(await screen.findByText("The task changed.")).toBeTruthy();
  expect(save).toHaveBeenCalledWith({ to: "ben", reason: "Shift ended" });
  expect(screen.getByDisplayValue("Shift ended")).toBeTruthy();
  expect(saved).not.toHaveBeenCalled();
});

it.each(["defer", "dnd", "service_declined", "late_service", "sendBack", "priority"] as const)(
  "requires a note for %s and rejects oversized submissions", kind => {
    const options = kind === "priority" ? priorityForm(task) : serviceForm(task, kind);
    const saved = show(options);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "x".repeat(501) } });
    press(String(options.submitText));
    expect(screen.getByText("Use 500 characters or fewer.")).toBeTruthy();
    expect(saved).not.toHaveBeenCalled();
  },
);
