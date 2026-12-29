// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import RequestsPage from "./page";

const data = vi.hoisted(() => ({
  stay: { id: "owned", confirmation_number: "TEST", status: "confirmed", room_type: "King", room_number: "FUTURE-ROOM" },
  requests: vi.fn(),
}));
vi.mock("@/lib/customer-auth", () => ({ requireCustomerSession: async () => ({ user: { id: "viewer" } }) }));
vi.mock("@/lib/customer", () => ({ getCustomerRequests: data.requests }));
vi.mock("@/lib/booking", () => ({ getGuestReservation: async () => data.stay }));
vi.mock("@/lib/request-catalog", () => ({ portalCatalogOptions: async () => [{ value: "stay_extension", label: "Extend stay" }] }));
vi.mock("@/components/customer/booking-holds-section", () => ({ BookingHoldsSection: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
afterEach(cleanup);

it("sends only the guest's own services, valid extension date and guest-facing repair information to detail", async () => {
  const common = {
    reservation_id: data.stay.id, reservation: data.stay, version: 1, batch_id: "one-batch", approval_status: "pending",
    created_at: "2026-12-20T00:00:00Z", status: "open", department: "front_desk", approval_note: "STAFF-REVIEW",
    priority: "STAFF-PRIORITY", escalation_status: "STAFF-ESCALATION", severity: "STAFF-SEVERITY",
  };
  data.requests.mockResolvedValue([
    { ...common, id: "first", request: "Extend stay", request_type: "stay_extension", requested_check_out: "2027-01-02" },
    { ...common, id: "second", request: "Aircon", request_type: "maintenance", department: "maintenance", requested_check_out: "2027-02-04",
      repair: { equipment: "air", hasPhoto: true, priority: "STAFF-REPAIR", reason: "STAFF-REASON", flags: ["STAFF-ONLY"] } },
    { ...common, id: "third", request: "Earlier extension", request_type: "stay_extension", requested_check_out: "2027-02-30" },
    { ...common, id: "fourth", request: "UNRELATED", request_type: "general", reservation_id: "other" },
  ]);
  const page = await RequestsPage({ searchParams: Promise.resolve({ reservation: "owned" }) });
  expect(data.requests).toHaveBeenCalledWith("viewer");
  expect(JSON.stringify(page.props.children[0].props.featured.props.batch)).not.toMatch(/FUTURE-ROOM|STAFF-|UNRELATED|2027-02/);
  render(page);
  fireEvent.click(screen.getByRole("button", { name: "View request" }));
  const details = within(screen.getByRole("dialog"));
  expect(details.getByText(/Requested check-out/).textContent).toMatch(/Jan.*2.*2027/);
  expect(details.getByRole("link", { name: "View original photo" }).getAttribute("href")).toBe("/api/maintenance/requests/second/photo");
  expect(document.body.textContent).not.toMatch(/FUTURE-ROOM|STAFF-|UNRELATED/);
});
