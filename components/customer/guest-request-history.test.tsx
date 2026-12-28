// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { GuestRequestCard, type GuestRequestItem } from "./guest-request-history";
import { GuestRequestForm } from "./guest-request-form";
import { groupRequestBatches } from "@/lib/request-batches";
import { portalOptions } from "@/lib/request-options";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace: vi.fn() }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const item: GuestRequestItem = {
  id: "one", batch_id: "batch", reservation_id: "booking", created_at: "2026-12-28T03:00:00Z",
  request_type: "extra_towels", request: "Extra towels: Extra towels × 2\nLeave at the door.", department: "housekeeping",
  approval_status: "pending", approval_note: null, approved_at: null, status: "open", version: 5,
};

it("shows a labeled stage and only allows withdrawal of an open, pending item", async () => {
  const send = vi.fn(async () => Response.json({ data: {} }));
  vi.stubGlobal("fetch", send);
  const [batch] = groupRequestBatches([item, { ...item, request: "Extra pillows", id: "two", request_type: "extra_pillows", approval_status: "approved", status: "in_progress" }]);
  render(<GuestRequestCard batch={batch} featured />);
  expect(screen.getByText("Awaiting review").querySelector("svg")).toBeTruthy();
  expect(screen.getByText("Review").getAttribute("aria-current")).toBe("step");
  fireEvent.click(screen.getByRole("button", { name: "View request" }));
  const detail = within(screen.getByRole("dialog"));
  expect(detail.getByText("In progress")).toBeTruthy();
  expect(detail.queryByRole("button", { name: /Withdraw Extra pillows/ })).toBeNull();
  fireEvent.click(detail.getByRole("button", { name: /Withdraw Extra towels/ }));
  const confirm = within(await screen.findByRole("dialog", { name: /Withdraw this service/ }));
  expect(confirm.getByText(/other services/)).toBeTruthy();
  fireEvent.click(confirm.getByRole("button", { name: "Withdraw" }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(send).toHaveBeenCalledWith("/api/account/requests/one/withdraw", expect.objectContaining({ method: "POST", body: JSON.stringify({ version: 5 }) }));
});

it("retains the selected services when editing the review", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  render(<GuestRequestForm reservations={[{ id: "stay", confirmation_number: "TEST", room_type: "King", status: "checked_in", room_number: "412" }]} options={portalOptions()} />);
  fireEvent.click(screen.getByRole("button", { name: "Make a request" }));
  const dialog = within(await screen.findByRole("dialog"));
  for (const name of ["Extra towels", "Extra pillows"]) fireEvent.click(dialog.getByRole("checkbox", { name }));
  const review = dialog.getByRole("button", { name: "Review request" });
  fireEvent.click(review);
  expect(send).not.toHaveBeenCalled();
  expect(dialog.getByRole("button", { name: "Submit request" })).not.toBe(review);
  fireEvent.click(screen.getByRole("button", { name: "Edit services" }));
  for (const name of ["Extra towels", "Extra pillows"]) expect(screen.getByRole("checkbox", { name })).toHaveProperty("checked", true);
});

it("keeps decline details visible and does not offer a withdrawal or a misleading progress bar", () => {
  const [batch] = groupRequestBatches([{ ...item, approval_status: "rejected", approval_note: "No clean towels left." }]);
  render(<GuestRequestCard batch={batch} />);
  fireEvent.click(screen.getByRole("button", { name: /Declined/ }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("No clean towels left.")).toBeTruthy();
  expect(dialog.queryByRole("button", { name: /Withdraw/ })).toBeNull();
  expect(dialog.queryByLabelText("Request progress")).toBeNull();
});
