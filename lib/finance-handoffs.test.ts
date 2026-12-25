import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  rpc: vi.fn(),
  owner: true as boolean,
  token: null as string | null,
}));

vi.mock("@/lib/owner-route", async () => {
  const { NextResponse } = await import("next/server");
  return {
    guardOwner: async () => boundary.owner
      ? { actorId: "owner-1", client: { rpc: boundary.rpc } }
      : NextResponse.json({ error: "Only the Owner can perform this action." }, { status: 403 }),
    ownerGuardFailed: (value: unknown) => value instanceof NextResponse,
  };
});
vi.mock("@/lib/env", () => ({ env: { get financeHandoffToken() { return boundary.token; } } }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: boundary.rpc } }));

const ownerOutcome = await import("@/app/api/owner/finance-handoffs/[id]/outcome/route");
const ownerResend = await import("@/app/api/owner/finance-handoffs/[id]/resend/route");
const inbound = await import("@/app/api/integrations/finance/handoffs/[id]/outcome/route");
const { refundHandoffLabel } = await import("@/lib/finance-handoff-labels");
const { financeTokenMatches } = await import("@/lib/finance-handoffs");

const id = "123e4567-e89b-42d3-a456-426614174000";
const key = "123e4567-e89b-42d3-a456-426614174001";
const params = { params: Promise.resolve({ id }) };
const post = (body: unknown, headers: Record<string, string> = {}) => new Request("http://haven.test/api/finance", {
  method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers },
});
const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261209010000_finance_handoffs.sql"), "utf8");

beforeEach(() => {
  boundary.rpc.mockReset();
  boundary.rpc.mockResolvedValue({ data: { id, status: "paid" }, error: null });
  boundary.owner = true;
  boundary.token = null;
});

describe("Owner sends a returned refund again", () => {
  it("passes only the note and retry key, with the Owner from the session", async () => {
    expect((await ownerResend.POST(post({ note: " Fixed the account name ", idempotencyKey: key }), params)).status).toBe(200);
    expect(boundary.rpc).toHaveBeenCalledWith("finance_resend_refund", { p_handoff_id: id, p_note: "Fixed the account name", p_idempotency_key: key, p_actor: "owner-1" });
  });

  it("refuses other roles, an empty note and extra fields, and explains a refusal", async () => {
    for (const body of [{ note: " ", idempotencyKey: key }, { note: "Fixed" }, { note: "Fixed", idempotencyKey: key, amount: 1 }])
      expect((await ownerResend.POST(post(body), params)).status).toBe(400);
    boundary.owner = false;
    expect((await ownerResend.POST(post({ note: "Fixed", idempotencyKey: key }), params)).status).toBe(403);
    expect(boundary.rpc).not.toHaveBeenCalled();
    boundary.owner = true;
    boundary.rpc.mockResolvedValueOnce({ data: null, error: { message: "FINANCE_RESEND_ALREADY_COVERED" } });
    const response = await ownerResend.POST(post({ note: "Fixed", idempotencyKey: key }), params);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("already covers this money");
  });
});

describe("Owner stand-in records Finance outcomes", () => {
  it("binds the outcome to the Owner session and the owner channel", async () => {
    const response = await ownerOutcome.POST(post({ status: "paid", reference: "FIN-001", idempotencyKey: key }), params);
    expect(response.status).toBe(200);
    expect(boundary.rpc).toHaveBeenCalledWith("finance_record_handoff_outcome", {
      p_handoff_id: id, p_status: "paid", p_reference: "FIN-001", p_note: null,
      p_idempotency_key: key, p_actor: "owner-1", p_channel: "owner",
    });
  });

  it("refuses other roles before reaching the database", async () => {
    boundary.owner = false;
    expect((await ownerOutcome.POST(post({ status: "accepted", idempotencyKey: key }), params)).status).toBe(403);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });

  it("requires a payout reference, a rejection reason and an idempotency key", async () => {
    for (const body of [{ status: "paid", idempotencyKey: key }, { status: "rejected", idempotencyKey: key }, { status: "accepted" }, { status: "accepted", idempotencyKey: key, p_actor: "forged" }]) {
      expect((await ownerOutcome.POST(post(body), params)).status).toBe(400);
    }
    expect(boundary.rpc).not.toHaveBeenCalled();
  });

  it("maps database refusals to friendly messages without leaking details", async () => {
    boundary.rpc.mockResolvedValueOnce({ data: null, error: { message: "FINANCE_HANDOFF_CLOSED internal context" } });
    const response = await ownerOutcome.POST(post({ status: "accepted", idempotencyKey: key }), params);
    expect(response.status).toBe(409);
    expect((await response.json()).error).not.toContain("internal context");
  });

  it("asks the Owner to wait while the record is being sent to Finance", async () => {
    boundary.rpc.mockResolvedValueOnce({ data: null, error: { message: "FINANCE_HANDOFF_SENDING" } });
    const response = await ownerOutcome.POST(post({ status: "paid", reference: "PAYOUT-1", idempotencyKey: key }), params);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("This record is being sent to Finance right now. Wait a minute, then try again.");
  });
});

describe("Finance inbound placeholder", () => {
  it("is disabled until FINANCE_HANDOFF_TOKEN is configured", async () => {
    expect((await inbound.POST(post({ status: "accepted", idempotencyKey: key }, { Authorization: "Bearer anything" }), params)).status).toBe(503);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });

  it("rejects a wrong token and calls the same RPC with no hotel actor", async () => {
    boundary.token = "t".repeat(40);
    expect((await inbound.POST(post({ status: "accepted", idempotencyKey: key }, { Authorization: "Bearer wrong" }), params)).status).toBe(401);
    expect(boundary.rpc).not.toHaveBeenCalled();
    const response = await inbound.POST(post({ status: "rejected", note: "Duplicate request", idempotencyKey: key }, { Authorization: `Bearer ${"t".repeat(40)}` }), params);
    expect(response.status).toBe(200);
    expect(boundary.rpc).toHaveBeenCalledWith("finance_record_handoff_outcome", expect.objectContaining({ p_actor: null, p_channel: "finance", p_status: "rejected" }));
  });

  it("compares bearer tokens only when one is configured", () => {
    const request = new Request("http://haven.test", { headers: { Authorization: "Bearer secret-value" } });
    expect(financeTokenMatches(request, null)).toBe(false);
    expect(financeTokenMatches(request, "secret-value")).toBe(true);
    expect(financeTokenMatches(request, "other-value")).toBe(false);
  });
});

describe("refund wording while Finance owns the payout", () => {
  it("shows staff and guests the handoff state", () => {
    expect(refundHandoffLabel("ready_for_finance", "staff")).toBe("Sent to Finance");
    expect(refundHandoffLabel("ready_for_finance", "guest")).toBe("Refund in process");
    expect(refundHandoffLabel("accepted", "guest")).toBe("Refund in process");
    expect(refundHandoffLabel(null, "staff")).toBeNull();
  });
});

describe("finance_handoffs migration", () => {
  it("keeps one idempotent, service-role-only record per source event", () => {
    expect(migration).toContain("constraint finance_handoffs_source_unique unique (kind, source_id)");
    expect(migration).toContain("check (kind in ('refund_request','cash_shift','operating_day'))");
    expect(migration).toContain("check (status in ('ready_for_finance','accepted','paid','rejected'))");
    expect(migration).toContain("alter table public.finance_handoffs enable row level security;");
    expect(migration).toContain("revoke all on public.finance_handoffs, public.finance_handoff_decisions from public, anon, authenticated;");
    expect(migration.match(/on conflict \(kind, source_id\) do nothing/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("writes handoffs in the same transaction as refund requests, drawer closes and night audits", () => {
    expect(migration).toContain("after insert or update of status on public.refund_requests");
    expect(migration).toContain("after update of status on public.cash_shifts");
    expect(migration).toContain("after insert on public.hotel_night_audits");
  });

  it("never stores guest contact details in the payload", () => {
    const withoutComments = migration.replace(/--[^\n]*/g, "");
    expect(withoutComments).not.toMatch(/guest_email|guest_name|phone|address/i);
  });

  it("settles a paid refund through the existing process_refund path", () => {
    expect(migration).toContain("perform * from process_refund(rr.id, p_actor, reference, 'noncash', null);");
    expect(migration).toContain("raise exception 'FINANCE_PAYOUT_REQUIRES_OWNER'");
    expect(migration).toContain("perform hotel_actor(p_actor, array['owner']);");
    expect(migration).toContain("'finance_handoff_outcome'");
  });
});
