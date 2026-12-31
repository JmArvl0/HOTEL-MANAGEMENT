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

const occupied = { id: "current", confirmation_number: "TEST", room_type: "King", status: "checked_in", room_number: "410", check_out: "2026-12-31" };

it("previews the date change across New Year and sends a request, never a room assignment", async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ data: [] }));
  vi.stubGlobal("fetch", send);
  render(<GuestRequestForm reservations={[occupied]} options={portalOptions()} />);
  for (const name of ["Stay extension request", "Room change request", "Review tray"]) {
    fireEvent.click(screen.getByRole("button", { name }));
  }
  const sheet = within(await screen.findByRole("dialog"));
  fireEvent.click(sheet.getByRole("button", { name: "Near the lift" }));
  const calendar = within(sheet.getByRole("group",{name:"Choose new checkout"}));
  fireEvent.click(calendar.getByRole("button", {name:/January 2, 2027|2 January 2027/}));
  expect(sheet.getByText("2 extra nights")).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(sheet.getByRole("button", {name:"Submit request"}));
  await screen.findByText("Submitted — Front Desk will review");
  expect(send.mock.calls[0][0]).toBe("/api/account/requests");
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({
    reservationId: "current", requestTypes: ["room_change","stay_extension"],
    requestedCheckOut: "2027-01-02", description: "Room preference · Near the lift",
  });
});

it("keeps one live tray across categories, search, quantity changes and service editing", async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ data: [] }));
  vi.stubGlobal("fetch", send);
  render(<GuestRequestForm reservations={[occupied]} options={[...portalOptions(), { value: "custom", label: "Spare charger" }]} />);
  const gallery = within(screen.getByRole("region", { name: "Room services" }));
  const tray = within(screen.getByRole("region", { name: "Your tray" }));
  fireEvent.click(gallery.getByRole("button", { name: "Essentials" }));
  fireEvent.click(gallery.getByRole("button", { name: "Extra towels" }));
  fireEvent.click(tray.getByRole("button", { name: "Increase Extra towels" }));
  fireEvent.keyDown(gallery.getByRole("button", { name: "Essentials" }), { key: "ArrowRight" });
  expect(gallery.getByRole("button", { name: "Room care" }).getAttribute("aria-pressed")).toBe("true");
  expect(gallery.queryByRole("button", { name: "Extra towels" })).toBeNull();
  fireEvent.click(gallery.getByRole("button", { name: "Other" }));
  fireEvent.change(gallery.getByRole("searchbox"), { target: { value: "charger" } });
  fireEvent.click(gallery.getByRole("button", { name: "Spare charger" }));
  expect(tray.getByText("2 services")).toBeTruthy();
  fireEvent.click(tray.getByRole("button", { name: "Review tray" }));
  expect(send).not.toHaveBeenCalled();
  const review = within(screen.getByRole("dialog"));
  expect(review.getByRole("button", { name: "Extra towels quantity, 2" })).toBeTruthy();
  fireEvent.click(review.getByRole("button", { name: "Edit services" }));
  fireEvent.click(review.getByRole("checkbox", { name: "Extra pillows" }));
  fireEvent.click(review.getByRole("button", { name: "Review request" }));
  fireEvent.click(review.getByRole("button", { name: "Submit request" }));
  await screen.findByText("Submitted — Front Desk will review");
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({
    reservationId: occupied.id, requestTypes: ["extra_towels", "extra_pillows", "custom"],
    description: "Extra towels × 2, Extra pillows × 1",
  });
  expect(tray.getByRole("button", { name: "Review tray" })).toHaveProperty("disabled", true);
});

it("caps a large catalog at twelve services and allows removal from the tray", () => {
  const options = Array.from({ length: 13 }, (_, index) => ({ value: "service" + index, label: "Service " + index }));
  render(<GuestRequestForm reservations={[occupied]} options={options} />);
  const gallery = within(screen.getByRole("region", { name: "Room services" }));
  for (const option of options.slice(0, 12)) fireEvent.click(gallery.getByRole("button", { name: option.label }));
  const last = gallery.getByRole("button", { name: "Service 12" });
  expect(last).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: "Remove Service 0" }));
  expect(last).toHaveProperty("disabled", false);
  fireEvent.click(last);
  expect(screen.getByText("12 services")).toBeTruthy();
});

it("rechecks an extension date whenever the guest changes stays", () => {
  const next = { ...occupied, id: "other", status: "confirmed", check_out: "2027-02-28" };
  render(<GuestRequestForm reservations={[occupied, next]} options={portalOptions()} />);
  fireEvent.click(screen.getByRole("button", { name: "Stay extension request" }));
  fireEvent.click(screen.getByRole("button", { name: "Review tray" }));
  const date = screen.getByLabelText(/Requested new check-out/) as HTMLInputElement;
  expect(date.min).toBe("2027-01-01");
  fireEvent.change(date, { target: { value: "2027-01-03" } });
  fireEvent.change(screen.getByRole("combobox", { name: /Reservation/ }), { target: { value: next.id } });
  expect(date.value).toBe("");
  expect(date.min).toBe("2027-03-01");
});

it("does not open a stale arrange link for a stay no longer eligible", async () => {
  render(<GuestRequestForm reservations={[]} options={portalOptions()} openInitially />);
  await new Promise(resolve => requestAnimationFrame(resolve));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("link", { name: "My reservations" }).getAttribute("href")).toBe("/my-reservations");
});

it("does not promote an approved service to in progress when a different item has finished", () => {
  const [batch] = groupRequestBatches([{ ...item, approval_status: "approved" },
    { ...item, id: "two", request: "Extra pillows", request_type: "extra_pillows", approval_status: "approved", status: "completed" }]);
  render(<GuestRequestCard batch={batch} featured />);
  expect(screen.getByText("Approved")).toBeTruthy();
  expect(screen.queryByText("In progress")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "View request" }));
  expect(within(screen.getByRole("dialog")).getByText("Completed")).toBeTruthy();
});
