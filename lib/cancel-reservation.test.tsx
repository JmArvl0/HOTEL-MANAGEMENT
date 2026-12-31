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
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { guestFolioAmounts } from "@/lib/customer";
import { formatPeso } from "@/lib/format";
import { ReservationHistory } from "../components/customer/reservation-history";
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
  it("renders a required textarea with no dropdown affordance", () => {
    expect(actions()).toContain("<textarea");
    expect(actions()).toContain("Why are you cancelling?");
    expect(actions()).not.toContain("SelectDialog");
    expect(actions()).not.toContain("HavenSelect");
    expect(actions()).not.toContain("<select");
    expect(actions()).not.toMatch(/chevron|dropdown arrow/i);
  });

  it("requires the reason client-side and server-side with the same floor", () => {
    expect(actions()).toContain("cancelReason.trim().length >= 3");
    expect(actions()).toContain("at least 3 characters");
    expect(route()).toContain("z.string().trim().min(3).max(500)");
  });

  it("shows the refund and needs a reason before the named button can cancel", async () => {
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
    await screen.findByText("You get back");
    expect(screen.getAllByText("₱2,500").length).toBeGreaterThan(0);
    expect(screen.getByText("Your room is released right away")).toBeTruthy();
    const dialog = screen.getByRole("dialog", { name: "Cancel your stay?" });
    const confirm = within(dialog).getByRole("button", { name: "Cancel reservation" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/Why are you cancelling/), { target: { value: "Change of plans" } });
    expect(confirm.disabled).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(confirm);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ reason: "Change of plans" }),
    });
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
    expect(within(screen.getByLabelText("Refund status")).getByText("₱3,480")).toBeTruthy();
    expect(screen.getByText("Refund in process")).toBeTruthy();
    const link = screen.getByRole("link", { name: /View refund status/ });
    expect(link.getAttribute("href")).toBe("/account/payments?q=HVN-001");
  });

  it("explains the no-refund outcome without inventing a request", () => {
    render(<ReservationDetailView data={base} />);
    expect(screen.getByText("No refund recorded")).toBeTruthy();
    expect(screen.queryByText("No refund due")).toBeNull();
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
    expect(screen.getByText("Refund issued")).toBeTruthy();
    expect(screen.getByText("Paid").closest("li")?.getAttribute("aria-current")).toBe("step");
  });

  it("shows the frozen cancellation window, including the actual applied tier, without issuing a claim", () => {
    render(<ReservationDetailView data={{
      ...base, settlement: { fee: 3480, collected: 3480, balance: 0 },
      cancellationPolicy: { fullRefundDays: 12, partialRefundDays: 5, partialRefundPercent: 60,
        hotelTimezone: "Asia/Manila", noShowCutoffTime: "11:59 PM", daysBefore: 2 },
    }} />);
    expect(screen.getByText("No refund due")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review refund policy" }));
    const detail = within(screen.getByRole("dialog", { name: "Refund policy" }));
    expect(detail.getByText("Original payments")).toBeTruthy();
    expect(detail.getByText("Cancellation fee")).toBeTruthy();
    expect(detail.getByRole("button", { name: /No deposit refund.*Applied/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(detail.getByRole("button", { name: /60% back/ }));
    expect(detail.getByText(/40% of the settled deposit/)).toBeTruthy();
    fireEvent.click(detail.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("distinguishes no settled payments from a missing settlement", () => {
    render(<ReservationDetailView data={{ ...base, settlement: { collected: 0, fee: 0, balance: 0 } }} />);
    fireEvent.click(screen.getByRole("button", { name: "Review refund policy" }));
    expect(screen.getByText("No verified payment was collected.")).toBeTruthy();
    expect(screen.queryByText("Applied")).toBeNull();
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

  it("shows a zero balance for settled cancellations in the stay pass", () => {
    // Regression: the card recomputed total-deposit math (₱63,800 "owed")
    // while detail/folio read the zeroed invoice.
    const row = { status: "cancelled", total: 63800, deposit: 0 };
    const invoice = { amount: 0, paid: 0, balance: 0, status: "cancelled", terminal_settlement: { feeAmount: 0 } };
    const summary = guestFolioAmounts({ ...row, invoice });
    expect(summary.balance).toBe(0);
    expect(guestFolioAmounts({ ...row, invoice: null }).balance).toBeNull();
    expect(read("app/(booking)/(customer)/my-reservations/page.tsx")).toContain("guestFolioAmounts(");
    render(<ReservationHistory page={1} today="2026-12-29" stays={[{
      id: "cancelled", reference: "HVN-1", room: "Twin", roomNumber: null,
      arrival: "2026-12-20", departure: "2026-12-24", status: row.status,
      group: null, guests: 2, sample: false, summary: { ...summary, submitted: null },
    }]} />);
    expect(within(screen.getByText("Final balance")).getByText(formatPeso(0))).toBeTruthy();
  });
});
