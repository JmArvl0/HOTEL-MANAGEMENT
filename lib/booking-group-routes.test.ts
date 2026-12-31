import { GROUP_PAYMENT_PENDING_MESSAGE } from "@/lib/error-messages";
import { userMessage } from "@/lib/errors";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as checkPromo } from "@/app/api/booking/promo-code/route";
import { GET as previewCancel, POST as cancelAsGuest } from "@/app/api/account/booking-groups/[id]/cancel/route";
import { GET as findBooking, POST as book } from "@/app/api/front-desk/booking-groups/route";
import { POST as bookOne } from "@/app/api/front-desk/reservations/route";
import { POST as collect } from "@/app/api/front-desk/booking-groups/[id]/payment/route";
import { POST as cancelAsStaff } from "@/app/api/front-desk/booking-groups/[id]/cancel/route";
import { PATCH as closeOne } from "@/app/api/staff/reservations/[id]/route";

const state = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), notify: vi.fn(), preview: vi.fn(), role: "", rooms: [] as object[] }));
vi.mock("next-auth", () => ({ getServerSession: state.auth }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/auth-request-budget", () => ({ authRequestBudget: async () => "allowed", requestAddress: () => "203.0.113.7" }));
vi.mock("@/lib/notifications", () => ({ notifyWithOptionalEmail: state.notify }));
vi.mock("@/lib/cancellation-preview-server", () => ({
  loadCancellationPreviews: (_db: unknown, rooms: object[]) => Promise.all(rooms.map(room => state.preview(room))),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {
  rpc: state.rpc,
  from: (table: string) => {
    const query = {
      select: () => query, eq: () => query, is: () => query,
      order: async () => ({ data: table === "reservations" ? state.rooms : [], error: null }),
      maybeSingle: async () => ({ data: { id: "user-1", role: state.role, active: true, recovery_required: false } }),
    };
    return query;
  },
} }));

const id = "22222222-2222-4222-8222-222222222222", key = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ id }) };
const signIn = (role: string | null) => { state.role = role ?? ""; state.auth.mockResolvedValue(role && { user: { id: "user-1", role, email: "guest@example.invalid" } }); };
const post = (body: unknown, method = "POST") => new Request("https://hotel.example.invalid/api", { method, body: JSON.stringify(body) });
const answer = (data: unknown) => state.rpc.mockResolvedValue({ data, error: null });
const refuse = (message: string, code?: string) => state.rpc.mockResolvedValue({ data: null, error: { message, code } });

beforeEach(() => {
  for (const mock of [state.auth, state.rpc, state.notify, state.preview]) mock.mockReset();
  state.rooms = [];
  signIn("front_desk");
});

const stay = { guestName: "Maria Santos", email: "maria@example.invalid", phone: "+639171234567", checkIn: "2027-01-10", checkOut: "2027-01-12", source: "Phone", idempotencyKey: key };
const room = { roomType: "King", guests: 2, quotedTotal: 9000 };

describe("Front Desk books several rooms", () => {
  it("sends every room in one request", async () => {
    answer({ reservation_id: "RSV-1", rooms: [] });
    expect((await book(post({ ...stay, rooms: [room, { ...room, roomType: "Twin" }] }))).status).toBe(201);
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith("hotel_staff_booking_group_create", expect.objectContaining({
      p_actor: "user-1", p_key: key, p_guest_name: "Maria Santos", p_rooms: [room, { ...room, roomType: "Twin" }] }));
  });
  it.each([[[room]], [Array(5).fill(room)], [[room, { ...room, guests: 0 }]], [undefined]])("refuses rooms %j before the database", async rooms => {
    expect((await book(post({ ...stay, rooms }))).status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("separates a refusal from an answer that was lost", async () => {
    refuse("ROOM_TYPE_UNAVAILABLE");
    const refused = await book(post({ ...stay, rooms: [room, room] }));
    expect([refused.status, await refused.json()]).toEqual([409, expect.objectContaining({ code: "ROOM_TYPE_UNAVAILABLE", outcome: "rejected" })]);
    refuse("connection reset");
    const lost = await book(post({ ...stay, rooms: [room, room] }));
    expect([lost.status, await lost.json()]).toEqual([503, expect.objectContaining({ outcome: "unknown" })]);
  });
  it("finds an earlier request by its key", async () => {
    answer(null);
    expect(await (await findBooking(new Request(`https://hotel.example.invalid/api?requestId=${key}`))).json()).toEqual({ data: null });
    expect(state.rpc).toHaveBeenCalledWith("hotel_staff_booking_group_result", { p_actor: "user-1", p_key: key });
  });
  it("keeps the one-room request as it was", async () => {
    answer({ reservation_id: "RSV-1" });
    await bookOne(post({ ...stay, ...room }));
    expect(state.rpc).toHaveBeenCalledWith("hotel_staff_booking_create", expect.objectContaining({ p_room_type: "King", p_guest_count: 2, p_quoted_total: 9000, p_legacy: false }));
  });
  it("refuses every other role", async () => {
    for (const role of ["guest", "manager", "housekeeping"]) {
      signIn(role);
      expect((await book(post({ ...stay, rooms: [room, room] }))).status).toBe(403);
      expect((await collect(post({ amount: 1, method: "cash", idempotencyKey: key }), params)).status).toBe(403);
      expect((await cancelAsStaff(post({ reasonCode: "change_of_plans" }), params)).status).toBe(403);
    }
    expect(state.rpc).not.toHaveBeenCalled();
  });
});

describe("one desk payment for the group", () => {
  it("records the amount once against the group", async () => {
    answer({ amount: 100.01, balance: 0, payments: [] });
    expect((await collect(post({ amount: 100.01, method: "cash", reference: "ignored", idempotencyKey: key }), params)).status).toBe(200);
    expect(state.rpc).toHaveBeenCalledWith("hms_collect_group_payment", { p_group: id, p_amount: 100.01, p_method: "cash", p_reference: null, p_key: key, p_staff: "user-1" });
  });
  it("needs a reference for electronic payments", async () => {
    expect((await collect(post({ amount: 100, method: "card", idempotencyKey: key }), params)).status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("explains a refusal", async () => {
    refuse("PAYMENT_EXCEEDS_BALANCE");
    expect((await (await collect(post({ amount: 100, method: "cash", idempotencyKey: key }), params)).json()).error).toContain("exceeds");
    refuse('duplicate key value violates unique constraint "payments_manual_reference_unique"', "23505");
    expect(await (await collect(post({ amount: 100, method: "gcash", reference: "AB1", idempotencyKey: key }), params)).json()).toMatchObject({ code: "DUPLICATE_PAYMENT_REFERENCE" });
  });
});

describe("cancelling the group", () => {
  it("lets Front Desk cancel with a listed reason and totals the refunds", async () => {
    answer([{ eligible_refund: "100.10" }, { eligible_refund: 200.2 }]);
    expect(await (await cancelAsStaff(post({ reasonCode: "change_of_plans" }), params)).json()).toEqual({ data: { rooms: 2, eligible_refund: 300.3 } });
    expect(state.rpc).toHaveBeenCalledWith("cancel_booking_group", { p_group: id, p_actor: "user-1", p_reason: "Guest changed plans", p_reason_code: "change_of_plans", p_rooms: null });
    await cancelAsStaff(post({ reasonCode: "change_of_plans", rooms: ["a"] }), params);
    expect(state.rpc).toHaveBeenLastCalledWith("cancel_booking_group", expect.objectContaining({ p_rooms: ["a"] }));
    expect((await cancelAsStaff(post({ reasonCode: "other" }), params)).status).toBe(400);
  });
  it("tells Front Desk to cancel unpaid rooms together", async () => {
    refuse("GROUP_PAYMENT_PENDING");
    const response = await closeOne(post({ status: "cancelled", reasonCode: "change_of_plans" }, "PATCH"), params);
    expect((await response.json()).error).toContain("Cancel all rooms together");
  });
  it("previews only the rooms that can still be cancelled", async () => {
    signIn("guest");
    state.rooms = [{ id: "a", room_type: "King", status: "confirmed" }, { id: "b", room_type: "Twin", status: "checked_in" }, { id: "c", room_type: "Twin", status: "confirmed" }];
    state.preview.mockResolvedValue({ netPaid: 1000.1, feeAmount: 0, retainedCharges: 0, eligibleAmount: 1000.1, depositPaid: 1000.1 });
    expect((await (await previewCancel(new Request("https://hotel.example.invalid"), params)).json()).data).toMatchObject({ rooms: [{ id: "a" }, { id: "c" }], eligibleAmount: 2000.2 });
    const ask = (query: string) => previewCancel(new Request(`https://hotel.example.invalid?${query}`), params);
    expect((await (await ask("room=c")).json()).data).toMatchObject({ rooms: [{ id: "c" }], eligibleAmount: 1000.1 });
    expect((await ask("room=a&room=b")).status).toBe(409);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("cancels for the guest once and sends one message", async () => {
    signIn("guest");
    answer([{ reservationId: "a", eligible_refund: 50 }, { reservationId: "c", eligible_refund: 0 }]);
    expect((await cancelAsGuest(post({ reason: "Plans changed" }), params)).status).toBe(200);
    expect(state.notify).toHaveBeenCalledTimes(1);
  });
  it("hides a booking that belongs to someone else", async () => {
    signIn("guest");
    refuse("RESERVATION_OWNERSHIP_REQUIRED");
    expect((await cancelAsGuest(post({ reason: "Plans changed" }), params)).status).toBe(404);
    expect(state.notify).not.toHaveBeenCalled();
  });
});

it("shows the group's own messages instead of a general one", () => {
  for (const message of [GROUP_PAYMENT_PENDING_MESSAGE, "Booking not found.", "Unable to cancel these rooms.", "Choose 2 to 4 rooms for one booking.",
    "One of these rooms was just taken, so no room was held. Go back and choose your rooms again."]) expect(userMessage(message)).toBe(message);
});

it("checks one promo code against all the rooms and says which room it is on", async () => {
  signIn("guest");
  answer({ code: "SAVE20", discountType: "percent", discountValue: 20, discount: "1000.00", position: 2 });
  const response = await checkPromo(post({ code: "save20", roomTypes: ["King", "Suite"], checkIn: "2027-01-10", checkOut: "2027-01-12" }));
  expect((await response.json()).data).toMatchObject({ discount: 1000, position: 2 });
  expect(state.rpc).toHaveBeenCalledWith("preview_group_promo_code", expect.objectContaining({ p_user: "user-1", p_room_types: ["King", "Suite"] }));
});
