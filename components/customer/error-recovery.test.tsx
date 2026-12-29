// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GuestRequestForm } from "./guest-request-form";
import { TransportationRequestForm } from "./transportation-request-form";
import PaymentCollectionDialog from "@/components/manager/payment-collection-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("retains the guest request draft and retry identity after a lost response", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch: private fixture host"))
    .mockResolvedValueOnce(Response.json({ data: [{ id: "request-fixture" }] }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<GuestRequestForm reservations={[{ id: "stay-fixture", confirmation_number: "STAY-FIXTURE", room_type: "Garden Twin" }]} options={[{ value: "extra_towels", label: "Extra towels" }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Make a request" }));
  fireEvent.click(screen.getByLabelText("Extra towels"));
  fireEvent.click(screen.getByRole("button", { name: "Review request" }));
  const note = view.baseElement.querySelector<HTMLTextAreaElement>('[name="description"]')!;
  fireEvent.change(note, { target: { value: "Please deliver after breakfast." } });
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Check its current status");
  expect(note.value).toBe("Please deliver after breakfast.");
  expect((screen.getByRole("button", { name: "Submit request" }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  await screen.findByText("Submitted — Front Desk will review");
  const payloads = fetcher.mock.calls.map(call => JSON.parse(call[1].body));
  expect(payloads[0].idempotencyKey).toBeTruthy();
  expect(payloads[1]).toEqual(payloads[0]);
  expect(view.baseElement.textContent).not.toContain("private fixture host");
});

it("releases transportation loading and reuses the request identity after a timeout", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error("private provider timeout"))
    .mockResolvedValueOnce(Response.json({ data: { id: "trip-fixture" } }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<TransportationRequestForm hotelLabel="HAVEN" today="2026-12-01" reservationSelected={false} openInitially={false}
    reservations={[{ id: "stay-fixture", confirmation_number: "STAY-FIXTURE", room_type: "Garden Twin", check_in: "2026-12-10", check_out: "2026-12-12", guests: 2,
      passenger: { name: "Synthetic passenger", phone: "+12025550101" } }]} />);
  fireEvent.click(screen.getByRole("button", { name: /Plan a ride/i }));
  expect(screen.queryByLabelText("Passenger name")).toBeNull();
  expect(screen.queryByLabelText("Contact number")).toBeNull();
  const form = view.baseElement.querySelector("form")!;
  for (const [name, value] of Object.entries({ pickupLocation: "Airport Terminal 3", pickupDate: "2026-12-10", pickupTime: "14:00" })) {
    fireEvent.change(form.querySelector(`[name="${name}"]`)!, { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.change(screen.getByRole("combobox", { name: /Vehicle preference/ }), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Quiet ride" }));
  expect(screen.queryByLabelText("Number of bags")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Help with luggage" }));
  const bags = screen.getByRole("spinbutton", { name: "Number of bags" }) as HTMLInputElement;
  expect(bags.required).toBe(true);
  fireEvent.change(bags, { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: /I agree to share/ }));
  fireEvent.submit(form);
  expect((await screen.findByRole("alert")).textContent).toContain("Check your transportation requests");
  expect((screen.getByRole("button", { name: "Send ride request" }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.submit(form);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  const first = JSON.parse(fetcher.mock.calls[0][1].body), second = JSON.parse(fetcher.mock.calls[1][1].body);
  expect(second).toEqual(first);
  expect(first.fleetPickup).toEqual({
    travelerName: "Synthetic passenger", phone: "+12025550101", vehicleSeats: "4", ridePreferences: ["QUIET_RIDE", "HELP_WITH_LUGGAGE"], luggageCount: 3, sharingEnabled: true,
  });
  expect(view.baseElement.textContent).not.toContain("private provider timeout");
});

it("keeps a confirmed payment receipt when refreshing the ledger fails", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: { receipt: { documentNumber: "RCPT-FIXTURE", snapshot: { balance: 0 } } } }));
  vi.stubGlobal("fetch", fetcher);
  render(<PaymentCollectionDialog reservation={{ id: "stay-fixture", guest_name: "Ava Reyes" }} role="front_desk" onClose={() => {}} onSaved={async () => { throw new Error("private refresh exception"); }} />);
  fireEvent.change(screen.getByLabelText("Amount (PHP)"), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "Review payment" }));
  fireEvent.click(screen.getByRole("button", { name: "Record ₱100.00 via Cash" }));
  expect(await screen.findByText("RCPT-FIXTURE")).toBeTruthy();
  expect(await screen.findByText("Payment recorded. We couldn't refresh the balance. Refresh the folio to check it.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Record / })).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(document.body.textContent).not.toContain("private refresh exception");
});

it("keeps towel and pillow quantities distinct in the shared Front Desk note", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [] }));
  vi.stubGlobal("fetch", fetcher);
  render(<GuestRequestForm reservations={[{ id: "stay-fixture", confirmation_number: null, room_type: "Garden Twin" }]}
    options={[{ value: "extra_towels", label: "Extra towels" }, { value: "extra_pillows", label: "Extra pillows" }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Make a request" }));
  fireEvent.click(screen.getByLabelText("Extra towels"));
  fireEvent.click(screen.getByLabelText("Extra pillows"));
  fireEvent.click(screen.getByRole("button", { name: "Review request" }));
  fireEvent.click(screen.getByRole("button", { name: "Extra towels quantity, 1" }));
  const increase = screen.getByRole("button", { name: "Increase quantity" });
  fireEvent.click(increase);
  fireEvent.keyDown(increase, { key: "Escape" });
  expect(screen.queryByRole("button", { name: "Increase quantity" })).toBeNull();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "After lunch" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  await screen.findByText(/Submitted — Front Desk/);
  expect(JSON.parse(fetcher.mock.calls[0][1].body).description).toBe("Extra towels × 2, Extra pillows × 1\nAfter lunch");
});
