// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/transport-pickup-route", () => ({
  guardPickupRequest: async () => ({ client: { rpc }, actor: "desk", role: "front_desk" }),
  pickupJson: (body: unknown, status = 200) => Response.json(body, { status }),
}));
vi.mock("@/lib/fleet-delivery", () => ({ deliverFleetRequest: vi.fn() }));

import { POST } from "@/app/api/transportation/[id]/fleet/route";
import { TransportPickupProfile } from "@/components/customer/transport-pickup-profile";

const id = "afce4596-944c-4a64-ad1e-29ae74e2cff7";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows Front Desk the Fleet fare without a way to charge it", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(String(url).endsWith("/fleet")
    ? { enabled: true, mode: "production", renewalEnabled: false, fare: { postedAmount: null, quote: { amountMinor: 123456, revision: "a".repeat(32) }, canPost: true },
      links: [{ id: "link-1", leg: "OUTBOUND", fleet_reference: "614", partner_status: "COMPLETED", fleet_transport_outbox: [], fleet_tracking_renewals: [], fleet_tracking_revocations: [] }] }
    : { profile: null })));
  render(<TransportPickupProfile requestId={id} requestVersion={1} staff canPrepare />);
  fireEvent.click(screen.getByRole("button", { name: "Pickup & Fleet" }));
  expect(await screen.findByText(/Fleet fare · .*1,234\.56/)).toBeTruthy();
  expect(screen.getByText(/For information only/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /on folio|no charge/i })).toBeNull();
});

it("refuses a charge sent from a page that was already open", async () => {
  const response = await POST(new Request("https://haven.invalid", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirmFare", revision: "a".repeat(32) }) }), { params: Promise.resolve({ id }) });
  expect(response.status).toBe(409); expect(rpc).not.toHaveBeenCalled();
});
