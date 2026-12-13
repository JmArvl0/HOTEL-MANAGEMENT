import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DetailsPage from "@/app/(booking)/booking/details/page";
import { GuestDetailsForm } from "@/components/booking/guest-details-form";

const state = vi.hoisted(() => ({ session: vi.fn(), hold: vi.fn(), profile: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: state.session }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); }, useRouter: () => ({}) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/booking-checkout-policy", () => ({ bookingCheckoutEnabled: async () => true }));
vi.mock("@/lib/exact-rooms", () => ({ getExactRooms: async () => [{ id: "room-1", number: "101", available: true }] }));
vi.mock("@/lib/hotel-policy", () => ({ getOperationalPolicy: async () => ({ checkInTime: "14:00" }), displayTime: () => "2:00 PM" }));
vi.mock("@/lib/inventory-request-options", () => ({ getPreArrivalOptions: async () => undefined, preArrivalServices: () => [] }));
vi.mock("@/lib/breakfast-server", () => ({ getBreakfastChoice: async () => null }));
vi.mock("@/lib/booking", async original => ({
  ...await original<typeof import("@/lib/booking")>(),
  getBookingTimezone: async () => "Asia/Manila", hotelToday: () => "2026-12-13",
  getDepositPolicy: async () => ({}), calculateReservationDeposit: () => ({ requiredDeposit: 100 }),
  getRoomType: async () => ({ id: "type-1", name: "King", availableUnits: 1, subtotal: 200, nights: 2, nightlyRate: 100, photos: [] }),
  getOwnedHold: state.hold, getGuestProfile: state.profile,
}));

const search = { roomType: "King", roomId: "room-1", checkIn: "2026-12-20", checkOut: "2026-12-22", guests: "2" };
const load = (extra = {}) => DetailsPage({ searchParams: Promise.resolve({ ...search, ...extra }) });
function form(node: ReactNode): Parameters<typeof GuestDetailsForm>[0] | undefined {
  if (Array.isArray(node)) return node.map(form).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return;
  return node.type === GuestDetailsForm ? node.props as unknown as Parameters<typeof GuestDetailsForm>[0] : form(node.props.children);
}

beforeEach(() => {
  state.session.mockReset().mockResolvedValue(null);
  state.hold.mockReset().mockResolvedValue(null);
  state.profile.mockReset().mockResolvedValue({ first_name: "Ava", email: "ava@example.invalid" });
});

describe("who can open guest details", () => {
  it("lets a visitor in with an empty form and the email step", async () => {
    const props = form(await load())!;
    expect(props.verifyEmail).toBe(true);
    expect(props.defaults).toMatchObject({ firstName: "", email: "", mobile: "" });
    expect(state.profile).not.toHaveBeenCalled();
  });
  it("treats a disabled or expired session as a visitor and shows none of its details", async () => {
    state.session.mockResolvedValue({ user: { id: "", role: "guest", disabled: true, name: "Old Name", email: "old@example.invalid" } });
    const props = form(await load())!;
    expect(props.verifyEmail).toBe(true);
    expect(JSON.stringify(props.defaults)).not.toMatch(/Old|old@/);
  });
  it("keeps the signed-in flow prefilled with no email step", async () => {
    state.session.mockResolvedValue({ activityId: "activity-1", user: { id: "guest-1", role: "guest", email: "ava@example.invalid" } });
    const props = form(await load())!;
    expect(props.verifyEmail).toBe(false);
    expect(props.defaults).toMatchObject({ firstName: "Ava", email: "ava@example.invalid" });
    expect(props.draftScope).toContain("activity-1");
  });
  it("still sends staff, unfinished sign-ins and visitors with someone's hold elsewhere", async () => {
    state.session.mockResolvedValue({ user: { id: "m", role: "manager" } });
    await expect(load()).rejects.toThrow("REDIRECT /manager_dashboard");
    state.session.mockResolvedValue({ user: { id: "", role: "guest", disabled: true, otpPending: true } });
    await expect(load()).rejects.toThrow("REDIRECT /verify?");
    state.session.mockResolvedValue(null);
    await expect(load({ hold: "05fd8571-ff9b-4368-a3a7-1419c953842e" })).rejects.toThrow("REDIRECT /login?booking=1");
    expect(state.hold).not.toHaveBeenCalled();
  });
});
