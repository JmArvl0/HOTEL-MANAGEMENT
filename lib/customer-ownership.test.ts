// §85 / §89 — the customer trust boundary, exercised rather than grepped.
//
// Every id belonging to the second customer contains the marker "BRAVO", so a
// single `not.toContain("BRAVO")` proves no reservation, invoice, payment, folio
// charge, refund, change request, financial document or guest request of theirs
// reached the first customer's page data.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeDb } from "@/lib/fake-supabase";

const fake = vi.hoisted(() => ({ db: {} as Record<string, Record<string, unknown>[]> }));
vi.mock("@/lib/supabase", async () => {
  const { fakeSupabase: make } = await import("@/lib/fake-supabase");
  return { supabase: make(fake.db as FakeDb) };
});
const nav = vi.hoisted(() => ({ redirected: [] as string[] }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { nav.redirected.push(path); throw new Error(`NEXT_REDIRECT:${path}`); },
}));

const { getCustomerFinancialSummary, getCustomerFolioDetails, getCustomerOverview, getCustomerReceipt, getCustomerRequests, getCustomerReservationDetail } = await import("@/lib/customer");
const { getGuestReservation, getGuestReservations, getOwnedHold, getGuestProfile } = await import("@/lib/booking");
const { requireCustomerSession } = await import("@/lib/customer-auth");
const { getServerSession } = await import("next-auth");

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const HOLD_A = "33333333-3333-3333-3333-333333333333";
const HOLD_BRAVO = "44444444-4444-4444-4444-444444444444";

/** The same records for both customers, distinguished only by owner. */
function seed(): FakeDb {
  const pair = <T extends Record<string, unknown>>(build: (tag: string) => T) => [build("alfa"), build("BRAVO")];
  return {
    reservations: pair((tag) => ({
      id: `res-${tag}`, user_id: tag === "alfa" ? A : B, guest_id: `guest-${tag}`,
      confirmation_number: `HVN-${tag}`, room_type: "Deluxe King", room_number: null,
      check_in: "2026-09-15", check_out: "2026-09-18", guests: 2, status: "confirmed",
      total: 30000, deposit: 9000, deposit_required: 9000, deposit_policy_snapshot: null,
      operational_policy_snapshot: null, payment_due_at: null, payment_status: "deposit",
      payment_method: "manual_gcash", source: "website", special_requests: "", expected_arrival: "",
      cancellation_reason: null, identity_status: "verified", created_at: "2026-09-01T00:00:00Z",
    })),
    invoices: pair((tag) => ({ id: `inv-${tag}`, reservation_id: `res-${tag}`, amount: 30000, paid: 9000, balance: 21000, status: "partial", method: "manual_gcash", due_date: "2026-09-15", created_at: "2026-09-01T00:00:00Z" })),
    payments: pair((tag) => ({ id: `pay-${tag}`, invoice_id: `inv-${tag}`, reservation_id: `res-${tag}`, amount: 9000, currency: "PHP", method: "manual_gcash", reference: `REF-${tag}`, purpose: "reservation_deposit", status: "paid", submitted_at: "2026-09-01T00:00:00Z", verified_at: "2026-09-01T01:00:00Z", created_at: "2026-09-01T00:00:00Z" })),
    folio_charges: pair((tag) => ({ id: `chg-${tag}`, invoice_id: `inv-${tag}`, reservation_id: `res-${tag}`, description: "Minibar", category: "food", amount: 500, status: "posted", created_at: "2026-09-16T00:00:00Z" })),
    room_charge_postings: pair((tag) => ({ reservation_id: `res-${tag}`, business_date: "2026-09-15", amount: tag === "alfa" ? 10000 : 7777 })),
    refund_requests: pair((tag) => ({ id: `ref-${tag}`, reservation_id: `res-${tag}`, reason: "Cancelled", paid_deposit: 9000, refund_basis_points: 10000, eligible_amount: 9000, status: "pending", reference: null, processed_at: null, created_at: "2026-09-02T00:00:00Z" })),
    reservation_change_requests: pair((tag) => ({ id: `chn-${tag}`, reservation_id: `res-${tag}`, requested_check_in: "2026-09-16", requested_check_out: "2026-09-19", requested_room_type: "Deluxe King", requested_guests: 2, requested_special_requests: "", calculated_total: 30000, payment_difference: 0, execution_status: "pending", reason: "Flight moved", status: "pending", created_at: "2026-09-03T00:00:00Z" })),
    financial_adjustments: pair((tag) => ({ id: `adj-${tag}`, invoice_id: `inv-${tag}`, reservation_id: `res-${tag}`, transaction_type: "discount", direction: "credit", amount: 100, reason: "Goodwill", created_at: "2026-09-04T00:00:00Z" })),
    financial_documents: pair((tag) => ({ id: `doc-${tag}`, document_number: `DOC-${tag}`, document_type: "receipt", reservation_id: `res-${tag}`, payment_id: `pay-${tag}`, created_at: "2026-09-05T00:00:00Z" })),
    guest_requests: pair((tag) => ({ id: `req-${tag}`, reservation_id: `res-${tag}`, request: `Extra towels for ${tag}`, request_type: "service", department: "housekeeping", priority: "normal", severity: null, escalation_status: null, status: "open", created_at: "2026-09-06T00:00:00Z" })),
    guests: pair((tag) => ({ id: `guest-${tag}`, user_account_id: tag === "alfa" ? A : B, name: `Guest ${tag}`, email: `${tag}@example.test`, phone: "0917", nationality: "PH", address: "Manila", first_name: "Guest", last_name: tag, special_requests: "" })),
    booking_holds: [
      { token: HOLD_A, user_id: A, room_type: "Deluxe King", check_in: "2026-09-15", check_out: "2026-09-18", status: "active", expires_at: "2099-01-01T00:00:00Z", reservation_id: null },
      { token: HOLD_BRAVO, user_id: B, room_type: "Deluxe King", check_in: "2026-09-15", check_out: "2026-09-18", status: "active", expires_at: "2099-01-01T00:00:00Z", reservation_id: null },
    ],
  };
}

beforeEach(() => {
  for (const key of Object.keys(fake.db)) delete fake.db[key];
  Object.assign(fake.db, seed());
  const reservations = new Map(fake.db.reservations.map((row) => [row.id, row]));
  for (const table of ["invoices", "refund_requests", "reservation_change_requests"]) {
    for (const row of fake.db[table]) row.reservations = reservations.get(row.reservation_id);
  }
  for (const payment of fake.db.payments) payment.invoices = { reservations: reservations.get(payment.reservation_id) };
  for (const request of fake.db.guest_requests) {
    request.reservation = reservations.get(request.reservation_id);
    request.reservations = request.reservation;
  }
  nav.redirected.length = 0;
  vi.mocked(getServerSession).mockReset();
});

describe("customer session guard", () => {
  it("sends an anonymous visitor to sign in and back to the portal", async () => {
    vi.mocked(getServerSession).mockResolvedValue(null);
    await expect(requireCustomerSession()).rejects.toThrow(/NEXT_REDIRECT/);
    expect(nav.redirected).toEqual(["/login"]);
  });

  it("refuses a disabled customer session", async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: A, role: "guest", disabled: true } } as never);
    await expect(requireCustomerSession()).rejects.toThrow(/NEXT_REDIRECT/);
    expect(nav.redirected).toEqual(["/login"]);
  });

  it("refuses a neutralized customer session with no account id", async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: "", role: "guest", disabled: false } } as never);
    await expect(requireCustomerSession()).rejects.toThrow(/NEXT_REDIRECT/);
    expect(nav.redirected).toEqual(["/verify?callbackUrl=%2Faccount"]);
  });

  it("refuses a staff session on customer pages", async () => {
    for (const role of ["owner", "admin", "manager", "front_desk", "housekeeping", "maintenance", "accounting"]) {
      nav.redirected.length = 0;
      vi.mocked(getServerSession).mockResolvedValue({ user: { id: A, role } } as never);
      await expect(requireCustomerSession()).rejects.toThrow(/NEXT_REDIRECT/);
      expect(nav.redirected).toEqual(["/manager_dashboard"]);
    }
  });

  it("admits a customer session unchanged", async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: A, role: "guest" } } as never);
    await expect(requireCustomerSession()).resolves.toMatchObject({ user: { id: A } });
    expect(nav.redirected).toEqual([]);
  });
});

describe("customer data ownership", () => {
  it("lists only the signed-in customer's reservations", async () => {
    const reservations = await getGuestReservations(A);
    expect(reservations.map((item) => item.id)).toEqual(["res-alfa"]);
  });

  it("refuses another customer's reservation by id", async () => {
    await expect(getGuestReservation(A, "res-BRAVO")).resolves.toBeNull();
    await expect(getGuestReservation(A, "res-alfa")).resolves.toMatchObject({ id: "res-alfa" });
  });

  it("refuses another customer's reservation detail page", async () => {
    await expect(getCustomerReservationDetail(A, "res-BRAVO")).resolves.toBeNull();
  });

  it("returns a reservation detail carrying no other customer's records", async () => {
    const detail = await getCustomerReservationDetail(A, "res-alfa");
    expect(detail).toMatchObject({ id: "res-alfa", nights: 3 });
    expect(detail?.payments.map((item) => item.id)).toEqual(["pay-alfa"]);
    expect(detail?.charges.map((item) => item.id)).toEqual(["chg-alfa"]);
    expect(detail?.refunds.map((item) => item.id)).toEqual(["ref-alfa"]);
    expect(detail?.changeRequests.map((item) => item.id)).toEqual(["chn-alfa"]);
    expect(detail?.invoice?.id).toBe("inv-alfa");
    expect(detail?.guest?.email).toBe("alfa@example.test");
    expect(JSON.stringify(detail)).not.toContain("BRAVO");
  });

  it("keeps payments, folio and refunds scoped in the financial view", async () => {
    const financials = await getCustomerFolioDetails(await getCustomerFinancialSummary(A));
    expect(financials).toHaveLength(1);
    const [reservation] = financials;
    expect(reservation.payments.map((item) => item.id)).toEqual(["pay-alfa"]);
    expect(reservation.charges.map((item) => item.id)).toEqual(["chg-alfa"]);
    expect(reservation.refunds.map((item) => item.id)).toEqual(["ref-alfa"]);
    expect(reservation.adjustments.map((item) => item.id)).toEqual(["adj-alfa"]);
    expect(JSON.stringify(financials)).not.toContain("BRAVO");
  });

  it("keeps guest requests scoped to the customer's own stays", async () => {
    const requests = await getCustomerRequests(A);
    expect(requests.map((item) => item.id)).toEqual(["req-alfa"]);
    expect(JSON.stringify(requests)).not.toContain("BRAVO");
  });

  it("builds notifications only from the customer's own records", async () => {
    const { notifications } = await getCustomerOverview(A);
    expect(notifications.length).toBeGreaterThan(0);
    expect(JSON.stringify(notifications)).not.toContain("BRAVO");
  });

  it("offers a receipt only for the guest's own eligible payment on a completed stay", async () => {
    fake.db.reservations[1].status = "checked_out";
    expect((await getCustomerOverview(A)).recentReceipt).toBeNull();
    fake.db.reservations[0].status = "checked_out";
    expect((await getCustomerOverview(A)).recentReceipt).toMatchObject({ paymentId: "pay-alfa", reference: "HVN-alfa" });
    fake.db.payments[0].status = "pending_verification";
    expect((await getCustomerOverview(A)).recentReceipt).toBeNull();
    fake.db.payments[0].status = "paid";
    fake.db.payments[0].purpose = "refund";
    expect((await getCustomerOverview(A)).recentReceipt).toBeNull();
  });

  it("returns nothing at all for a customer with no records", async () => {
    await expect(getCustomerFinancialSummary("99999999-9999-9999-9999-999999999999")).resolves.toEqual([]);
    await expect(getCustomerRequests("99999999-9999-9999-9999-999999999999")).resolves.toEqual([]);
  });

  it("refuses another customer's booking hold, and any malformed token", async () => {
    await expect(getOwnedHold(HOLD_BRAVO, A)).resolves.toBeNull();
    await expect(getOwnedHold(HOLD_A, A)).resolves.toMatchObject({ user_id: A });
    await expect(getOwnedHold("not-a-uuid", A)).resolves.toBeNull();
  });

  it("resolves a guest profile through the account link, not a guessable email", async () => {
    await expect(getGuestProfile(A, "BRAVO@example.test")).resolves.toMatchObject({ email: "alfa@example.test" });
  });

  it("survives duplicate guest rows instead of 500ing the profile page", async () => {
    fake.db.guests.push({
      id: "guest-alfa-dupe", user_account_id: A, name: "Guest alfa dupe",
      email: "alfa@example.test", phone: "0918", nationality: "PH", address: "Cebu",
      first_name: "Guest", last_name: "alfa", special_requests: "",
      created_at: "2026-09-07T00:00:00Z",
    });
    await expect(getGuestProfile(A, "alfa@example.test")).resolves.toMatchObject({ email: "alfa@example.test" });
  });

  it("never exposes credential or session columns to the portal", async () => {
    const detail = JSON.stringify(await getCustomerReservationDetail(A, "res-alfa"));
    for (const secret of ["password_hash", "session_token", "service_role", "staff_note", "internal_note"]) {
      expect(detail).not.toContain(secret);
    }
  });
});

// The single authorized door for a receipt: an id goes in, a document or null
// comes out. Ownership AND eligibility are both decided here, so a customer
// cannot change an id in a URL — or in the JSON route — to reach another
// guest's receipt, or to reach one for money that was never settled.
describe("customer receipt authorization", () => {
  it("issues the owning customer their own receipt", async () => {
    const receipt = await getCustomerReceipt(A, "pay-alfa");
    expect(receipt).toMatchObject({ paymentReference: "pay-alfa", reservationNumber: "HVN-alfa", amount: 9000 });
    // A real financial_documents number, carried through rather than invented.
    expect(receipt?.documentNumber).toBe("DOC-alfa");
  });

  it("refuses another customer's payment id", async () => {
    await expect(getCustomerReceipt(A, "pay-BRAVO")).resolves.toBeNull();
    await expect(getCustomerReceipt(B, "pay-BRAVO")).resolves.toMatchObject({ paymentReference: "pay-BRAVO" });
  });

  it("refuses a payment whose reservation belongs to someone else", async () => {
    // pay-alfa points at res-BRAVO: the payment row is reachable, the stay is not.
    fake.db.payments[0].reservation_id = "res-BRAVO";
    await expect(getCustomerReceipt(A, "pay-alfa")).resolves.toBeNull();
  });

  it("refuses an unsettled payment, so no receipt exists for unverified money", async () => {
    for (const status of ["pending_verification", "failed", "expired", "refunded"]) {
      fake.db.payments[0].status = status;
      await expect(getCustomerReceipt(A, "pay-alfa")).resolves.toBeNull();
    }
  });

  it("refuses a refund, which the staff document RPC refuses too", async () => {
    fake.db.payments[0].purpose = "refund";
    await expect(getCustomerReceipt(A, "pay-alfa")).resolves.toBeNull();
  });

  it("returns null for an id that does not exist, rather than throwing", async () => {
    await expect(getCustomerReceipt(A, "00000000-0000-0000-0000-000000000000")).resolves.toBeNull();
  });

  it("carries no other customer's value anywhere in the document", async () => {
    const receipt = JSON.stringify(await getCustomerReceipt(A, "pay-alfa"));
    expect(receipt).not.toContain("BRAVO");
    // Payment proof is deliberately absent: the receipt is not the upload.
    for (const proof of ["proof_original_name", "proof_path", "proof_url", "signedUrl"]) {
      expect(receipt).not.toContain(proof);
    }
  });

  it("leaves the document number null when no receipt was ever issued", async () => {
    fake.db.financial_documents = [];
    const receipt = await getCustomerReceipt(A, "pay-alfa");
    expect(receipt?.documentNumber).toBeNull();
    // The payment's own id still identifies it; the two are never conflated.
    expect(receipt?.paymentReference).toBe("pay-alfa");
  });
});
