import { beforeEach, expect, it, vi } from "vitest";
import { getConciergeDesk } from "./concierge-desk";
import { DEFAULT_WEBSITE_CONTENT } from "./website-content";

const sample = vi.hoisted(() => ({
  stays: vi.fn(), meal: vi.fn(), requests: vi.fn(), site: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/booking", () => ({ hotelToday: () => "2032-01-19", calculateNights: () => 2 }));
vi.mock("@/lib/ai/gemini-client", () => ({ generateJson: vi.fn() }));
vi.mock("@/lib/customer", () => ({ getCustomerRequests: sample.requests }));
vi.mock("@/lib/website-content-server", () => ({ getPublishedWebsiteContent: sample.site }));
vi.mock("@/lib/breakfast-server", async importOriginal => ({
  ...await importOriginal<typeof import("./breakfast-server")>(), getGuestBreakfast: sample.meal,
}));
vi.mock("@/lib/request-catalog", () => ({ portalCatalogOptions: async () => [{ value: "extra_towels", label: "Towels" }] }));
vi.mock("@/lib/hotel-policy", async importOriginal => {
  const policy = await importOriginal<typeof import("./hotel-policy")>();
  return { ...policy, getOperationalPolicy: async () => policy.DEFAULT_OPERATIONAL_POLICY };
});
vi.mock("@/lib/supabase", () => ({ supabase: {
  from(table: string) {
    if (table !== "reservations") throw new Error("Unexpected chat lookup");
    return { select() { return this; }, eq() { return this; }, in() { return this; }, order() { return this; }, limit: sample.stays };
  },
} }));

const stay = {
  id: "s1", status: "confirmed", room_number: "502", room_type: "Twin", check_in: "2032-01-19", check_out: "2032-01-21",
  operational_policy_snapshot: { checkInTime: "14:00", checkOutTime: "12:00", hotelTimezone: "Asia/Manila" },
  early_check_in_from: "2032-01-18T01:00:00Z", late_checkout_until: "2032-01-21T06:00:00Z",
};
beforeEach(() => {
  vi.clearAllMocks();
  sample.stays.mockResolvedValue({ data: [stay] });
  sample.site.mockResolvedValue({ content: DEFAULT_WEBSITE_CONTENT, images: [], unavailable: true });
  const request = { id: "one", status: "open", approval_status: "pending", reservation_id: stay.id, version: 4 };
  sample.requests.mockResolvedValue([request, { ...request, reservation_id: "other" }, { ...request, status: "completed" }]);
  sample.meal.mockResolvedValue({
    stay, snapshot: { venue: "Terrace", guests: 2, start: "07:00", end: "10:00", timezone: "Asia/Manila" },
    days: [
      { service_date: "2032-01-20", allowance: 2, used: 2, pass_code: "redacted" },
      { service_date: "2032-01-21", allowance: 2, used: 1, pass_code: "redacted" },
    ],
  });
});

it("keeps the booking times, ignores stale approvals and returns only the next usable breakfast date", async () => {
  const desk = await getConciergeDesk("guest", "Sofia");
  expect(desk.stay).toMatchObject({ room: null, checkInTime: "14:00", checkOutTime: "14:00" });
  expect(desk.requests).toHaveLength(1);
  expect(desk.requests[0]).toMatchObject({ id: "one", canWithdraw: true });
  expect(sample.meal).toHaveBeenCalledWith("guest", "s1");
  expect(desk.breakfast).toMatchObject({ remaining: 1, date: "2032-01-21", href: "/my-reservations/s1/breakfast?date=2032-01-21" });
  expect(JSON.stringify(desk)).not.toMatch(/502|redacted/);
  expect(desk.contact).toBeNull();
  expect(desk.images?.breakfast).toBeUndefined();
});

it("skips request and breakfast reads for a pending stay", async () => {
  sample.stays.mockResolvedValue({ data: [{ ...stay, status: "pending" }] });
  const desk = await getConciergeDesk("guest", null);
  expect(desk.stay).toMatchObject({ room: null, ready: false });
  expect(desk.services).toEqual([]);
  expect(sample.meal).not.toHaveBeenCalled();
  expect(sample.requests).not.toHaveBeenCalled();
});

it("keeps current room and requests available when meal data fails", async () => {
  sample.stays.mockResolvedValue({ data: [{ ...stay, status: "checked_in" }] });
  sample.meal.mockRejectedValueOnce(new Error("Offline"));
  const desk = await getConciergeDesk("guest", null);
  expect(desk.stay?.room).toBe("502");
  expect(desk.requests).toHaveLength(1);
  expect(desk.breakfast).toBeNull();
});
