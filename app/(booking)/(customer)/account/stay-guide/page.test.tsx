import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import { DEFAULT_OPERATIONAL_POLICY } from "@/lib/hotel-policy";
import StayGuidePage from "./page";

const source = vi.hoisted(() => ({
  from: vi.fn(),
  web: vi.fn(),
  session: vi.fn(async () => ({ user: { id: "viewer" } })),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabase: { from: source.from, rpc: async () => ({ data: null }) } }));
vi.mock("@/lib/customer-auth", () => ({ requireCustomerSession: source.session }));
vi.mock("@/lib/website-content-server", () => ({ getPublishedWebsiteContent: source.web }));
vi.mock("@/lib/location-content-server", () => ({
  getPublishedLocation: async () => ({ content: { hotel: null }, unavailable: true }),
}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); }, useRouter: () => ({}) }));

const stay = {
  id: "mine", confirmation_number: "HV77", check_in: "2031-05-20", check_out: "2031-05-22",
  room_number: "secret room", room_type: "Deluxe", status: "confirmed", checked_out_at: null,
  operational_policy_snapshot: { ...DEFAULT_OPERATIONAL_POLICY, checkInTime: "14:15", checkOutTime: "11:30" },
  early_check_in_from: "2031-05-20T03:00:00Z", late_checkout_until: "2031-06-03T06:00:00Z",
  breakfast_snapshot: {
    offerId: "a1efbbc4-1a00-4feb-b20a-37be9772796a", mode: "included", unitMinor: 0, guests: 2, mornings: 2,
    firstDate: "2031-05-21", lastDate: "2031-05-22", venue: "Restaurant", timezone: "Asia/Manila", start: "06:00", end: "10:00",
  },
};

function database(fail = false) {
  const reservations = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), gte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), data: [stay], error: fail,
  };
  const servings = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    data: [{ service_date: "2031-05-21", allowance: 2, used: 0, pass_code: "private code" }],
  };
  source.from.mockImplementation(table => table === "reservations" ? reservations : servings);
  return { reservations, servings };
}
const read = (reservation?: string) => StayGuidePage({ searchParams: Promise.resolve({ reservation }) });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2031-05-19T00:12:00Z"));
  source.web.mockResolvedValue({ content: DEFAULT_WEBSITE_CONTENT, unavailable: false, images: [] });
});
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

it("scopes stay and meal reads and projects the guest's saved terms without the pass secret or assigned room", async () => {
  const { reservations, servings } = database();
  const data = (await read("mine")).props.data;
  expect(source.session).toHaveBeenCalledOnce();
  expect(reservations.eq).toHaveBeenCalledWith("user_id", "viewer");
  expect(servings.eq).toHaveBeenCalledWith("reservation_id", "mine");
  expect(servings.select).toHaveBeenCalledWith("service_date,allowance,used");
  expect(JSON.stringify(data)).not.toMatch(/private code|secret room/);
  expect(data.checkIn).toBe("11:00");
  expect(data.checkOut).toBe("11:30");
  expect(data.stay.meal.days[0].eligible).toBe(true);
  expect(data.images.breakfast.src).toContain("breakfast.png");
});

it("rejects a foreign or inactive stay before any breakfast lookup", async () => {
  const { servings } = database();
  await expect(read("other")).rejects.toThrow("not found");
  expect(servings.select).not.toHaveBeenCalled();
});

it("does not use the website seed as published content during an outage", async () => {
  database(true);
  source.web.mockResolvedValue({ content: DEFAULT_WEBSITE_CONTENT, unavailable: true, images: [] });
  const data = (await read("mine")).props.data;
  expect(data.stayUnavailable).toBe(true);
  expect(data.stay).toBeNull();
  expect(data.dining).toBeNull();
  expect(data.facilities).toHaveLength(0);
  expect(data.images.breakfast).toBeUndefined();
  expect(data.deskHours).toBeUndefined();
});
