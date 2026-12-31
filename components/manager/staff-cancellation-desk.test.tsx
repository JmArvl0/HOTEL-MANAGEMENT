// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { previewCancellationRefund } from "@/lib/cancellation-preview";
import type { BookingGroup } from "@/lib/booking-groups";
import type { ReservationDetail } from "./manager-dashboard-shared";
import { StaffCancellationDesk } from "./staff-cancellation-desk";

const policy = { fullRefundDays: 10, partialRefundDays: 4, partialRefundBasisPoints: 2500, hotelTimezone: "Asia/Manila" };
const checkIn = "2027-01-20";
const detail = { reservation: { id: "A", guest_name: "Alex", status: "confirmed", check_in: checkIn, check_out: "2027-01-23" } } satisfies Pick<ReservationDetail, "reservation">;
const group = { id: "test", reference: "Group", rooms: ["A", "B"].map((id, i) => ({
  id, position: i + 1, roomNumber: String(301 + i), roomType: "Double", status: "confirmed",
})) } as BookingGroup;
function setup(cutoffReached = true) {
  const calls = vi.fn(async (_url: string, init: RequestInit) => Response.json({ data: init?.method ? {} : ["A", "B"].map((id, i) => ({
    ...previewCancellationRefund({ checkIn, policy, today: "2027-01-14", depositPaid: (i + 1) * 1000, netPaid: (i + 1) * 1000 + 500 }),
    id, cutoffReached, cutoff: "23:00",
  })) }));
  vi.stubGlobal("fetch", calls);
  return { calls, props: { detail, onClose: vi.fn(), onDone: vi.fn() } };
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("reviews only selected rooms and sends identifiers and the reason, never the preview amounts", async () => {
  const { calls, props } = setup();
  render(<StaffCancellationDesk {...props} status="cancelled" canManage group={group}/>);
  const result = await screen.findByRole("region", { name: "Cancellation and refund" });
  expect(within(result).getByText("₱750", { selector: "strong" })).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: /302/ }));
  expect(within(result).getByText("₱1,750")).toBeTruthy();
  fireEvent.click(screen.getByText("Refund policy"));
  expect(screen.getByText("25% back")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Full deposit/ }));
  expect(screen.getByText(/No deposit is kept/)).toBeTruthy();
  expect(within(result).getByText("₱1,750")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Other"));
  const confirm = screen.getByRole("button", { name: "Cancel 2 rooms" }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Weather" } });
  fireEvent.click(confirm);
  await waitFor(() => expect(props.onDone).toHaveBeenCalledOnce());
  expect(calls).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(calls.mock.calls[1][1].body))).toEqual({ rooms: ["A","B"], reasonCode: "other", reason: "Weather" });
});

it("uses the no-show fee and returns only excess funds once the hotel cutoff is reached", async () => {
  const { calls, props } = setup();
  render(<StaffCancellationDesk {...props} status="no_show" canManage/>);
  await screen.findByText("No-show cutoff reached");
  expect(screen.getByText("₱500")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Unable to contact the guest"));
  fireEvent.click(screen.getByRole("button", { name: "Mark reservation as no-show" }));
  await waitFor(() => expect(props.onDone).toHaveBeenCalledOnce());
  expect(calls.mock.calls[1][1].method).toBe("PATCH");
  expect(JSON.parse(String(calls.mock.calls[1][1].body)).status).toBe("no_show");
});

it("blocks an early no-show and never offers a write to oversight roles", async () => {
  const { calls, props } = setup(false);
  const { unmount } = render(<StaffCancellationDesk {...props} status="no_show" canManage/>);
  await screen.findByText("No-show cutoff pending");
  fireEvent.click(screen.getByLabelText("Unable to contact the guest"));
  expect((screen.getByRole("button", { name: "Mark reservation as no-show" }) as HTMLButtonElement).disabled).toBe(true);
  unmount();
  render(<StaffCancellationDesk {...props} status="cancelled" canManage={false}/>);
  await screen.findByText("Estimated refund");
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel reservation" })).toBeNull();
  expect(calls.mock.calls.every(([, init]) => !init.method)).toBe(true);
});

it("requires a verified cutoff after a failed no-show preview and keeps the selected reason on retry", async () => {
  const { calls, props } = setup();
  calls.mockResolvedValueOnce(Response.json({ error: "Unavailable" }, { status: 503 }));
  render(<StaffCancellationDesk {...props} status="no_show" canManage/>);
  await screen.findByText("Estimate unavailable");
  fireEvent.click(screen.getByLabelText("Unable to contact the guest"));
  const confirm = screen.getByRole("button", { name: "Mark reservation as no-show" }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("No-show cutoff reached");
  expect(confirm.disabled).toBe(false);
  expect(calls.mock.calls.every(([, init]) => !init.method)).toBe(true);
});
