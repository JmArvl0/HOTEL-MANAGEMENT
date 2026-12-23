// @vitest-environment jsdom
// Customer cancel-reservation workflow contracts.
//
// What this pins down:
// - the reason input is a required free-text textarea (never a dropdown),
// - the pre-commit preview is snapshot-derived and read-only,
// - eligible cancellations auto-create exactly one Accounting refund (no
//   manual "Request Refund" step), retries stay idempotent,
// - the customer gets toast + bell confirmation and a folio handoff,
// - cancellation/inventory/refund responsibilities stay separated.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { guestFolioAmounts } from "@/lib/customer";
import {
  cancellationWindowsFromSnapshot,
  previewCancellationRefund,
} from "./cancellation-preview";
import {
  ReservationDetailView,
  type ReservationDetailViewData,
} from "../components/customer/reservation-detail-view";
import { ReservationActions } from "../components/customer/reservation-actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/components/customer/customer-toast", () => ({
  useCustomerToast: () => vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const actions = () => read("components/customer/cancel-reservation.tsx");
const detail = () => read("components/customer/reservation-detail-view.tsx");
const route = () => read("app/api/account/reservations/[id]/cancel/route.ts");
const getSlice = () => {
  const source = route();
  return source.slice(source.indexOf("export async function GET")) + readFileSync("lib/cancellation-preview-server.ts", "utf8");
};

const windows = { fullRefundDays: 14, partialRefundDays: 7, partialRefundBasisPoints: 5000, hotelTimezone: "Asia/Manila" };
const preview = (checkIn: string, depositPaid: number, policy = windows) =>
  previewCancellationRefund({ checkIn, today: "2026-09-18", policy, depositPaid });

describe("preview math (mirrors cancel_reservation semantics)", () => {
  it("grants a full refund at and beyond the full window", () => {
    expect(preview("2026-10-02", 9000).eligibility).toBe("full");
    expect(preview("2026-10-02", 9000).eligibleAmount).toBe(9000);
    expect(preview("2026-10-05", 9000).eligibleAmount).toBe(9000);
  });

  it("grants the snapshot partial rate inside the partial window", () => {
    const partial = preview("2026-09-28", 9000);
    expect(partial.eligibility).toBe("partial");
    expect(partial.basisPoints).toBe(5000);
    expect(partial.eligibleAmount).toBe(4500);
  });

  it("grants nothing inside the no-refund window", () => {
    const none = preview("2026-09-20", 9000);
    expect(none.eligibility).toBe("none");
    expect(none.eligibleAmount).toBe(0);
  });

  it("never fabricates a refund on an unpaid reservation", () => {
    expect(preview("2026-10-05", 0).eligibleAmount).toBe(0);
    expect(preview("2026-10-05", 0).eligibility).toBe("full");
  });

  it("reads windows from the booking-time snapshot, not globals", () => {
    const policy = cancellationWindowsFromSnapshot({
      hotelTimezone: "Asia/Manila",
      cancellationFullRefundDays: 30,
      cancellationPartialRefundDays: 10,
      cancellationPartialRefundBasisPoints: 2500,
    });
    expect(preview("2026-10-05", 8000, policy).eligibility).toBe("partial");
    expect(preview("2026-10-05", 8000, policy).eligibleAmount).toBe(2000);
  });

  it("renders the policy summary from snapshot values, never frontend constants", () => {
    const policy = cancellationWindowsFromSnapshot({
      cancellationFullRefundDays: 30,
      cancellationPartialRefundDays: 10,
      cancellationPartialRefundBasisPoints: 2500,
    });
    const summary = preview("2026-10-05", 8000, policy).policySummary;
    expect(summary).toContain("30");
    expect(summary).toContain("10");
    expect(summary).toContain("25%");
    expect(summary).not.toContain("14+ days");
  });
});

describe("cancel reason input", () => {
  const cancelFlow = () => {
    const source = actions();
    return source.slice(
      source.indexOf("Cancellation review: consequences and required reason"),
      source.indexOf("Change Request — one complete modal"),
    );
  };

  it("renders a required textarea with no dropdown affordance", () => {
    expect(actions()).toContain("<textarea");
    expect(actions()).toContain("Reason for cancellation");
    expect(actions()).toContain("Tell us why you're cancelling this reservation.");
    expect(cancelFlow()).not.toContain("SelectDialog");
    expect(cancelFlow()).not.toContain("HavenSelect");
    expect(cancelFlow()).not.toContain("<select");
    expect(cancelFlow()).not.toMatch(/chevron|dropdown arrow/i);
  });

  it("requires the reason client-side and server-side with the same floor", () => {
    expect(actions()).toContain("cancelReason.trim().length >= 3");
    expect(actions()).toContain("at least 3 characters");
    expect(route()).toContain("z.string().trim().min(3).max(500)");
  });

  it("requires a second explicit confirmation before sending cancellation", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            eligibility: "partial",
            eligibleAmount: 2500,
            depositPaid: 5000,
            feeAmount: 2500,
            netPaid: 5000,
            retainedCharges: 0,
            basisPoints: 5000,
            daysBefore: 10,
            policySummary: "Partial refund under your booking policy.",
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { eligible_refund: 2500 } }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ReservationActions
        id="reservation-1"
        status="confirmed"
        checkIn="2026-11-20"
        checkOut="2026-11-22"
        roomType="Garden Twin"
        openRequest={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel reservation" }));
    await screen.findByText("Cancellation & refund");
    fireEvent.change(screen.getByLabelText(/Reason for cancellation/), { target: { value: "Change of plans" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to cancellation" }));

    expect(screen.getByRole("dialog", { name: "Confirm cancellation" })).toBeTruthy();
    expect(screen.getByText(/Are you sure you want to cancel this reservation/i)).toBeTruthy();
    expect(screen.getByText(/Cancellation fee: ₱2,500/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect((screen.getByLabelText(/Reason for cancellation/) as HTMLTextAreaElement).value).toBe("Change of plans");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Continue to cancellation" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel reservation" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ reason: "Change of plans" }),
    });
  });

  it("keeps the preview and required reason in the first dialog", () => {
    expect(actions()).not.toContain("PromptDialog");
    expect(actions()).toContain("ConfirmDialog");
    expect(actions()).toContain("cancel-consequence-panel");
  });
});

describe("preview endpoint (read-only by construction)", () => {
  it("serves an ownership-scoped snapshot preview without writing", () => {
    const get = getSlice();
    expect(get).toContain("operational_policy_snapshot");
    expect(get).toContain("reservation.user_id !== session.user.id");
    expect(get).toContain("previewCancellationRefund");
    expect(get).not.toContain('rpc("cancel_reservation")');
    expect(get).not.toMatch(/\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
  });

  it("rejects non-cancellable reservations before any math", () => {
    expect(getSlice()).toContain('["pending", "confirmed"].includes(String(reservation.status))');
  });

  it("uses settled deposits for the fee and settled receipts for the refundable credit", () => {
    const get = getSlice();
    expect(get).toContain('row.purpose === "reservation_deposit"');
    expect(get).toContain('row.purpose === "refund" ? -1 : 1');
    expect(get).toContain('eq("status", "paid")');
  });

  it("fetches the preview from the cancel endpoint the route actually serves", () => {
    // Regression: the client called .../cancel/preview, which never existed,
    // so every preview 404'd and the Cancel button stayed disabled.
    expect(actions()).toContain("`/api/account/reservations/${id}/cancel`");
    expect(actions()).toContain("`${path}?${new URLSearchParams(");
    expect(actions()).not.toContain("cancel/preview");
  });
});

describe("cancel execution and refund handoff", () => {
  it("posts only the free-text reason — no client-trusted amounts", () => {
    const source = actions();
    const submit = source.slice(source.indexOf("async function handleCancelSubmit"), source.indexOf("async function handleChangeSubmit"));
    // The POST payload carries exactly the reason; the server derives
    // ownership, status, and every refund figure. Reading the server's own
    // response (eligible_refund) for the toast is display, not trust.
    expect(submit).toContain("JSON.stringify({ reason: trimmedReason })");
    expect(submit).not.toMatch(/JSON\.stringify\(\{[^}]*refund/i);
    expect(submit).not.toMatch(/JSON\.stringify\(\{[^}]*(userId|paymentStatus|eligibleAmount)/);
  });

  it("confirms through the shared toast and refreshes, with no manual refund step", () => {
    const source = actions();
    expect(source).toContain("useCustomerToast");
    expect(source).toContain("Reservation cancelled");
    expect(source).not.toMatch(/Request [Rr]efund/);
    expect(detail()).not.toMatch(/Request [Rr]efund/);
  });

  it("records exactly one persistent bell entry per cancelled reservation", () => {
    expect(route()).toContain("notifyWithOptionalEmail");
    expect(route()).toContain('type: "reservation_cancelled"');
    expect(route()).toContain("/my-reservations/${id}");
    expect(read("lib/notifications.ts")).toContain('"reservation_cancelled"');
    const migration = read("supabase/migrations/20261008010000_reservation_cancelled_notifications.sql");
    expect(migration).toContain("'reservation_cancelled'");
    expect(migration).toContain("notifications_cancelled_once");
  });

  it("keeps the authoritative RPC semantics untouched", () => {
    const migration = read("supabase/migrations/20260828050000_connected_hotel_workflows.sql");
    expect(migration).toContain("if eligible>0 then insert into refund_requests");
    expect(migration).toContain("if r.status='cancelled'then return query");
    expect(migration).toContain("CANCELLATION_REASON_REQUIRED");
    expect(migration).toContain("purpose='reservation_deposit'and status='paid'");
  });
});

describe("cancelled detail refund section", () => {
  const base: ReservationDetailViewData = {
    id: "res-1",
    confirmationNumber: "HVN-001",
    roomType: "Garden Twin",
    checkIn: "2026-10-02",
    checkOut: "2026-10-04",
    nights: 2,
    guests: 2,
    status: "cancelled",
    paymentStatus: "refund_pending",
    guestName: "Mark Cruz",
    guestEmail: "mark@example.com",
    guestPhone: "+639171234567",
    roomNumber: null,
    identityStatus: "verified",
    source: "website",
    specialRequests: null,
    expectedArrival: null,
    cancellationReason: "Change of plans",
    checkInTime: "2:00 PM",
    checkOutTime: "12:00 PM",
    transportLines: [],
    policyText: "Cancellation policy text.",
    pendingNotice: null,
    money: { stayTotal: 11600, folioTotal: 11600, depositRequired: 3480, paid: 3480, balance: 0, nightly: 5800 },
    charges: [],
    roomNights: [],
    payments: [],
    refunds: [],
    changeRequests: [],
    transportation: [],
  };

  it("shows the eligible refund with a folio handoff when refundable", () => {
    render(
      <ReservationDetailView
        data={{
          ...base,
          refunds: [{ id: "ref-1", reason: "Cancelled", eligibleAmount: 3480, status: "pending", createdAt: "2026-09-18T00:00:00Z" }],
        }}
      />,
    );
    expect(screen.getByLabelText("Refund status")).toBeTruthy();
    expect(screen.getByText(/Eligible refund/)).toBeTruthy();
    expect(screen.getByText("Refund in process")).toBeTruthy();
    const link = screen.getByRole("link", { name: /View refund status/ });
    expect(link.getAttribute("href")).toBe("/account/payments?stay=cancelled&pay=refund");
  });

  it("explains the no-refund outcome without inventing a request", () => {
    render(<ReservationDetailView data={base} />);
    expect(screen.getByText("No refund due")).toBeTruthy();
    expect(screen.getByText(/not eligible for a refund under the policy/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /View refund status/ })).toBeNull();
  });

  it("maps a processed refund to customer-safe completed wording", () => {
    render(
      <ReservationDetailView
        data={{
          ...base,
          refunds: [{ id: "ref-1", reason: "Cancelled", eligibleAmount: 3480, status: "processed", createdAt: "2026-09-18T00:00:00Z" }],
        }}
      />,
    );
    expect(screen.getByText("Completed")).toBeTruthy();
  });

  it("opens the refund explanation modal when clicking 'See more' on a no-refund reservation", () => {
    render(<ReservationDetailView data={base} />);
    const seeMoreBtn = screen.getByRole("button", { name: /see more/i });
    expect(seeMoreBtn).toBeTruthy();

    // Modal is initially closed
    expect(screen.queryByRole("dialog")).toBeNull();

    // Click "See more"
    fireEvent.click(seeMoreBtn);

    // Modal opens
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    expect(screen.getByText("Refund Policy & Eligibility")).toBeTruthy();
    expect(screen.getByText("Non-refundable notice window")).toBeTruthy();
    expect(screen.getByText("Reservation financial breakdown")).toBeTruthy();
    expect(screen.getByText("Booking cancellation policy rules")).toBeTruthy();

    // Click Close
    const closeBtn = screen.getByRole("button", { name: "Close" });
    fireEvent.click(closeBtn);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("explains zero payments collected when deposit paid is 0", () => {
    render(
      <ReservationDetailView
        data={{
          ...base,
          money: { ...base.money, paid: 0 },
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /see more/i }));
    expect(screen.getByText("No payments or deposits collected")).toBeTruthy();
    expect(screen.getByText(/No reservation deposit or stay payment was collected/)).toBeTruthy();
  });
});

describe("cancel settles pending state (20261024080000)", () => {
  const settle = () => read("supabase/migrations/20261024080000_cancel_settles_pending_state.sql");

  it("expires awaiting-verification deposits at cancel time", () => {
    // Regression: the phantom "Awaiting Verification" folio entry on
    // cancelled stays — the payment rows were never touched by cancel.
    expect(settle()).toContain("purpose='reservation_deposit' and status='pending_verification'");
    expect(settle()).toContain("status='expired'");
  });

  it("never moves paid deposit rows, which stay the refund basis", () => {
    // protect_settled_payment forbids any status change off 'paid'; the
    // expire update must be scoped to pending_verification only, and the
    // paid-deposit sum that drives eligibility must still be read first.
    expect(settle()).toContain("purpose='reservation_deposit'and status='paid'");
    expect(settle()).not.toMatch(/status='paid'[^;]*status='(expired|failed)'/);
  });

  it("stamps payment_status failed only when no refund is eligible", () => {
    expect(settle()).toContain("payment_status=case when eligible>0 then payment_status else'failed'end");
  });

  it("shows a zero balance for cancelled stays on the history card", () => {
    // Regression: the card recomputed total-deposit math (₱63,800 "owed")
    // while detail/folio read the zeroed invoice.
    const row = { status: "cancelled", total: 63800, deposit: 0 };
    const invoice = { amount: 0, paid: 0, balance: 0, status: "cancelled", terminal_settlement: { feeAmount: 0 } };
    expect(guestFolioAmounts({ ...row, invoice }).balance).toBe(0);
    expect(guestFolioAmounts({ ...row, invoice: null }).balance).toBeNull();
    expect(read("components/customer/guest-reservation-card.tsx")).toContain("guestFolioAmounts(");
  });
});
