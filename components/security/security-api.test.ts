import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as policy, PATCH } from "@/app/api/admin/security-policy/route";
import { GET as delivery } from "@/app/api/admin/email-delivery/route";
import { resetAuditResponse } from "@/lib/reset-audit";

const mocks = vi.hoisted(() => ({
  actor: { role: "admin" }, current: vi.fn(), count: vi.fn(), rpc: vi.fn(), insert: vi.fn(), verify: vi.fn(),
  configured: vi.fn(), issuable: vi.fn(), checks: vi.fn(),
}));
vi.mock("@/lib/admin-route", () => ({
  guardAdmin: async () => ({ role: mocks.actor.role, actorId: "operator", client: {
    rpc: mocks.rpc,
    from: () => ({ insert: mocks.insert, select() { return this; }, in() { return this; },
      eq() { return this; }, order() { return this; }, gte() { return this; }, lte: mocks.count,
      single: mocks.current, maybeSingle: mocks.current, limit: mocks.checks }),
  } }),
  adminGuardFailed: () => false,
}));
vi.mock("@/lib/auth-otp", () => ({ otpIssuable: mocks.issuable }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/otp-transport", () => ({ smtpConfigured: mocks.configured, smtpSender: () => "Hotel", verifySmtpConnection: mocks.verify }));
vi.mock("@/lib/supabase", () => ({ supabase: null }));

function save(loginOtpEnabled = true) {
  return PATCH(new Request("http://localhost/api/admin/security-policy", { method: "PATCH",
    body: JSON.stringify({ version: 3, reason: "Policy review", persistentSessionEnabled: true, cookieEnabled: true,
      idleTimeoutMinutes: 30, absoluteSessionMinutes: 480, loginOtpEnabled, otpTtlSeconds: 300,
      otpResendCooldownSeconds: 60, otpMaxAttempts: 5 }) }));
}

describe("Haven Security · policy transitions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.actor.role = "admin";
    mocks.current.mockResolvedValue({ data: { version: 3, login_otp_enabled: false } });
    mocks.configured.mockReturnValue(true);
    mocks.issuable.mockReturnValue({ ok: true });
    mocks.verify.mockResolvedValue({ ok: true });
    mocks.rpc.mockResolvedValue({ data: { version: 4 } });
    mocks.insert.mockResolvedValue({ error: null });
  });
  it("keeps changes admin-only and never checks email on stale submissions", async () => {
    mocks.actor.role = "owner";
    expect((await save()).status).toBe(403);
    mocks.actor.role = "admin";
    mocks.current.mockResolvedValue({ data: { version: 4 } });
    expect((await save()).status).toBe(409);
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects missing setup, failed handshakes, and unrecorded checks", async () => {
    mocks.issuable.mockReturnValueOnce({ ok: false });
    expect((await save()).status).toBe(422);
    mocks.configured.mockReturnValueOnce(false);
    expect((await save()).status).toBe(422);
    expect(mocks.verify).not.toHaveBeenCalled();
    mocks.verify.mockResolvedValueOnce({ ok: false, reason: "failed", message: "Connection failed." });
    expect((await save()).status).toBe(422);
    mocks.insert.mockResolvedValueOnce({ error: { message: "offline" } });
    expect((await save()).status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("requires an audited live check only on activation and keeps version enforcement", async () => {
    expect((await save()).status).toBe(200);
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ action: "smtp_connection_tested", user_id: "operator" }));
    expect(mocks.rpc).toHaveBeenCalledWith("admin_update_security_policy", expect.objectContaining({
      p_actor_user_id: "operator", p_expected_version: 3, p_login_otp_enabled: true,
    }));
    mocks.current.mockResolvedValue({ data: { version: 3, login_otp_enabled: true } });
    mocks.configured.mockReturnValue(false);
    expect((await save()).status).toBe(200);
    expect((await save(false)).status).toBe(200);
    expect(mocks.verify).toHaveBeenCalledTimes(1);
  });
  it("projects only tracked policy changes and distinguishes missing history from zero resets", async () => {
    mocks.count.mockResolvedValueOnce({ count: 0 });
    mocks.checks.mockResolvedValueOnce({ data: [{ created_at: "2026-01-01T00:00:00Z", user_id: null,
      before_data: { idle_timeout_minutes: 30, login_otp_enabled: false, private: "unrelated" },
      after_data: { idleTimeoutMinutes: 45, loginOtpEnabled: false, version: 3, reason: "Desk coverage" },
    }] });
    const { data } = await (await policy()).json();
    expect(data.recoveryCount).toBe(0);
    expect(data.revisions).toEqual([{ updatedBy: "Unknown", updatedAt: "2026-01-01T00:00:00Z",
      version: 3, reason: "Desk coverage", changes: [{ label: "Inactivity timeout", from: "30 min", to: "45 min" }] }]);
    expect(data.history).toEqual(data.revisions[0]);
    mocks.count.mockResolvedValueOnce({ error: { message: "offline" } });
    mocks.checks.mockResolvedValueOnce({ error: { message: "offline" } });
    expect((await (await policy()).json()).data).toMatchObject({ recoveryCount: null, revisions: null });
  });
  it("returns dated evidence without treating old results as current readiness", async () => {
    mocks.checks.mockResolvedValue({ data: [{ created_at: "2020-01-01", action: "smtp_connection_tested", after_data: { ok: true, extra: "private" } }] });
    const { data } = await (await delivery()).json();
    expect(data.checks).toEqual([{ at: "2020-01-01", kind: "connection", result: "passed" }]);
    expect(data).not.toHaveProperty("otpReady");
    mocks.checks.mockResolvedValue({ error: { message: "offline" } });
    expect((await (await delivery()).json()).data.checks).toBeNull();
  });
});

const sample = Array.from({ length: 106 }, (_, index) => ({
  id: "row-" + index, created_at: "2025-01-01T16:00:00.000Z", email: "sample@example.test", status: "requested",
  selfie_url: "private/path", token_id: "private", otp_verified: false,
}));
function ledger(rows: typeof sample, missing = false) {
  return { from() {
    let matches = rows;
    const builder = {
      select() { return this; }, order() { return this; },
      single: async () => ({ data: { hotel_timezone: "Asia/Manila" } }),
      eq(key: string, value: string) { if (key === "status") matches = matches.filter(r => r.status === value); return this; },
      gte(_: string, value: string) { matches = matches.filter(r => r.created_at >= value); return this; },
      lt(_: string, value: string) { matches = matches.filter(r => r.created_at < value); return this; },
      lte(_: string, value: string) { matches = matches.filter(r => r.created_at <= value); return this; },
      range(start: number, end: number) { return { data: matches.slice(start, end + 1), count: matches.length, error: missing ? { code: "42P01" } : null }; },
      then(done: (result: unknown) => void) { done({ count: matches.length }); },
    };
    return builder;
  } } as unknown as Parameters<typeof resetAuditResponse>[1];
}
const request = (query: string) => new Request("http://localhost/?" + query);
describe("Recovery ledger", () => {
  it("pages beyond 100 without sending private media paths or token identifiers", async () => {
    const { data } = await (await resetAuditResponse(request("period=all&page=21"), ledger(sample))).json();
    expect(data.total).toBe(106);
    expect(data.counts.requested).toBe(106);
    expect(data.rows).toHaveLength(5);
    expect(data.rows[0]).toMatchObject({ id: "row-100", has_selfie: true });
    expect(JSON.stringify(data)).not.toContain("private");
  });
  it("applies both inclusive hotel dates before counting", async () => {
    const rows = ["2025-01-01T15:59:59.999Z", "2025-01-01T16:00:00.000Z", "2025-01-02T15:59:59.999Z", "2025-01-02T16:00:00.000Z"]
      .map((created_at, i) => ({ ...sample[i], created_at }));
    const { data } = await (await resetAuditResponse(request("period=custom&from=2025-01-02&to=2025-01-02"), ledger(rows))).json();
    expect(data.total).toBe(2);
    expect(data.counts.requested).toBe(2);
    expect(data.rows[0].id).toBe("row-1");
  });
  it("rejects invalid ranges and distinguishes unavailable data from no results", async () => {
    expect((await resetAuditResponse(request("period=custom&from=2025-01-01&to=2025-02-01"), ledger([]))).status).toBe(400);
    expect((await resetAuditResponse(request("period=all"), ledger([], true))).status).toBe(503);
    expect((await (await resetAuditResponse(request("period=all"), ledger([]))).json()).data.rows).toEqual([]);
  });
});
