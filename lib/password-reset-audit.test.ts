import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as recover } from "@/app/api/recover/[token]/route";
import { POST as verify } from "@/app/api/password-reset/verify/route";
import { GET as selfie } from "@/app/api/admin/password-resets/[id]/selfie/route";
import { buildPasswordResetOtpEmail, buildRecoveryLinkEmail, maskEmail } from "@/lib/otp-email";

const migration = readFileSync("supabase/migrations/20261022010000_password_reset_audit.sql", "utf8").replace(/\r\n/g, "\n");
const recoverRoute = readFileSync("app/api/recover/[token]/route.ts", "utf8");
const recoverPage = readFileSync("app/recover/[token]/page.tsx", "utf8");
const withoutSelfie = readFileSync("supabase/migrations/20261213050000_recovery_without_selfie.sql", "utf8");
const requestRoute = readFileSync("app/api/password-reset/request/route.ts", "utf8");
const verifyRoute = readFileSync("app/api/password-reset/verify/route.ts", "utf8");
const adminSelfieRoute = readFileSync("app/api/admin/password-resets/[id]/selfie/route.ts", "utf8");
const ledger = readFileSync("lib/reset-audit.ts", "utf8");
const adminDataRoute = readFileSync("app/api/admin/data/route.ts", "utf8");

describe("password reset audit migration", () => {
  it("creates the reset-attempt ledger with the required columns", () => {
    for (const column of ["user_id", "token_id", "challenge_id", "email", "ip_address", "user_agent", "otp_verified", "selfie_url", "status", "completed_at"])
      expect(migration).toContain(column);
    expect(migration).toContain("create table if not exists public.password_reset_logs");
  });
  it("constrains status to the lifecycle values", () =>
    expect(migration).toContain("check (status in ('requested', 'otp_verified', 'completed', 'failed'))"));
  it("creates a private recovery-selfies bucket with image limits", () => {
    expect(migration).toContain("'recovery-selfies'");
    expect(migration).toContain("5242880");
    expect(migration).toContain("image/webp");
  });
  it("locks the ledger to the service role behind RLS", () => {
    expect(migration).toContain("alter table public.password_reset_logs enable row level security");
    expect(migration).toContain("grant all on table public.password_reset_logs to service_role");
  });
  it("marks the reset log completed from the recovery transaction", () =>
    expect(migration).toContain("update public.password_reset_logs set status = 'completed'"));
  it("shares the OTP challenge table under a reset purpose", () =>
    expect(migration).toContain("'password_reset'"));
});

describe("recovery links without a selfie", () => {
  it("collects no new selfies", () => {
    expect(recoverRoute + recoverPage).not.toMatch(/selfie|camera/i);
    expect(withoutSelfie).toContain("drop function public.stage_recovery_selfie(text,text,text,text)");
    expect(withoutSelfie).not.toMatch(/delete from|drop table|drop column/i);
  });
  it("logs who completed the reset", () => {
    expect(recoverRoute).toContain("p_ip_address");
    expect(recoverRoute).toContain("p_user_agent");
    expect(withoutSelfie).toContain("insert into audit_logs");
    expect(withoutSelfie).toContain("status='completed'");
  });
  it("marks the attempt failed when the link is invalid", () =>
    expect(recoverRoute).toContain('update({ status: "failed" })'));
});

describe("self-service reset request and verification", () => {
  it("never reveals whether an address holds an account", () => {
    // One success answer, built from the typed address and the policy only.
    expect(requestRoute.match(/ok: true/g)).toHaveLength(1);
    expect(requestRoute).toMatch(/ok: true, masked: maskEmail\(email\), challengeId,\s+expiresAt: inSeconds\(otpTtlSeconds\), resendAvailableAt: inSeconds\(otpResendCooldownSeconds \+ 5\),\s+}\);\s+}\s+async function issueReset/);
    expect(requestRoute).not.toMatch(/account (not found|does not exist)/i);
  });
  it("rate-limits requests per email per hour", () => {
    expect(requestRoute).toContain('authRequestBudget("password_reset"');
    expect(requestRoute).toContain("password_reset_logs");
  });
  it("issues the code through the audited OTP challenge RPC", () => {
    expect(requestRoute).toContain('rpc("auth_otp_issue_for_purpose"');
    expect(requestRoute).toContain("purpose: \"password_reset\"");
    expect(requestRoute).toContain("buildPasswordResetOtpEmail");
  });
  it("rotates the pre-verification token and emails only the fresh link", () => {
    expect(verifyRoute).toContain('rpc("auth_otp_verify_for_purpose"');
    expect(verifyRoute).toContain("delete().eq(\"id\", row.token_id)");
    expect(verifyRoute).toContain("buildRecoveryLinkEmail");
    expect(verifyRoute).toContain("otp_verified: true");
  });
});

describe("admin reset audit surface", () => {
  it("serves reset attempts without storage paths", () => {
    expect(adminDataRoute).toContain('section==="password_resets"');
    expect(adminDataRoute).toContain("resetAuditResponse(request,db)");
    expect(ledger).toContain("has_selfie");
    expect(ledger).toContain("password_reset_logs");
    expect(ledger).not.toContain("...row");
  });
  it("distinguishes an unavailable ledger from an empty list", () => {
    expect(ledger).toContain('code === "42P01"');
    expect(ledger).toContain('status: 503');
  });
  it("inspects selfies through short-lived signed URLs only", () => {
    expect(adminSelfieRoute).toContain("guardAdmin");
    expect(adminSelfieRoute).toContain("createSignedUrl(path, 60)");
    expect(adminSelfieRoute).not.toMatch(/getPublicUrl/);
  });
});

describe("reset email content", () => {
  it("masks the mailbox", () => expect(maskEmail("ada@example.com")).toBe("a***@example.com"));
  it("builds a reset code email distinct from the login code", () => {
    const message = buildPasswordResetOtpEmail({ code: "123456", ttlMinutes: 5 });
    expect(message.subject).toContain("password-reset");
    expect(message.text).toContain("123456");
  });
  it("builds a one-time link email without a selfie step", () => {
    const message = buildRecoveryLinkEmail({ link: "https://x/recover/abc" });
    expect(message.text).toContain("https://x/recover/abc");
    expect(message.text + message.html).not.toMatch(/selfie/i);
  });
});

// Use the real Supabase query builder with local HTTP responses only.
const io = vi.hoisted(() => ({
  fetch: vi.fn(), send: vi.fn(), session: vi.fn(), later: [] as (() => Promise<void>)[],
}));
vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return { supabase: createClient("https://db.example.invalid", "fixture", {
    global: { fetch: io.fetch }, auth: { persistSession: false },
  }) };
});
vi.mock("next/server", async original => ({
  ...await original<typeof import("next/server")>(),
  after: (task: () => Promise<void>) => { io.later.push(task); },
}));
vi.mock("next-auth", () => ({ getServerSession: io.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/security-policy", () => ({ getSecurityPolicy: async () => ({ otpMaxAttempts: 5 }) }));
vi.mock("@/lib/otp-transport", () => ({ sendAccountEmail: io.send }));

describe("staff recovery routes", () => {
  const email = "staff@example.invalid";
  const userId = randomUUID();
  const token = randomUUID();
  const post = (body: object) => new Request("https://untrusted.invalid/api", {
    method: "POST", headers: { "x-vercel-forwarded-for": "192.0.2.12" }, body: JSON.stringify(body),
  });
  const finish = () => {
    const password = "Aa9!" + randomUUID();
    return recover(post({ password, confirmPassword: password, email: "other@example.invalid" }),
      { params: Promise.resolve({ token }) });
  };
  const reply = (data: unknown, status = 200) => io.fetch.mockResolvedValueOnce(Response.json(data, { status }));
  const url = (index: number) => new URL(io.fetch.mock.calls[index][0]);
  const verifyStaff = () => {
    reply({ userId });
    reply([{ id: "log", user_id: userId, email, token_id: "old" }]);
    reply([{ role: "manager", active: true, account_status: "active" }]);
    reply(null);
    reply([{ id: "new" }]);
    reply(null);
    return verify(post({ challengeId: randomUUID(), code: "123456" }));
  };

  beforeEach(() => {
    io.fetch.mockReset();
    io.send.mockReset().mockResolvedValue({ ok: true });
    io.later.length = 0;
    vi.stubEnv("OTP_HASH_SECRET", randomUUID());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects unknown links before bcrypt and filters out consumed, expired and guest proofs", async () => {
    const hash = vi.spyOn(bcrypt, "hash");
    reply([]);
    const response = await finish();
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("This recovery link is invalid or expired.");
    expect(hash).not.toHaveBeenCalled();
    expect(io.fetch).toHaveBeenCalledTimes(1);
    expect(url(0).pathname).toBe("/rest/v1/account_recovery_tokens");
    expect(Object.fromEntries(url(0).searchParams)).toMatchObject({
      token_hash: "eq." + createHash("sha256").update(token).digest("hex"),
      used_at: "is.null", guest_reset_version: "is.null", expires_at: expect.stringMatching(/^gt\.\d{4}-/),
    });
    expect(io.later).toHaveLength(0);
  });

  it.each(["front_desk", "owner", "admin", "manager"])("notifies the recovered %s after success", async role => {
    reply([{ id: "grant" }]);
    reply(userId);
    reply([{ email, role }]);
    reply([{ email: "owner@example.invalid" }, { email: "admin@example.invalid" }]);
    expect((await finish()).status).toBe(200);
    expect(url(1).pathname).toBe("/rest/v1/rpc/complete_account_recovery");
    expect(io.send).not.toHaveBeenCalled();
    for (const task of io.later) await task();
    expect(url(2).searchParams.get("id")).toBe("eq." + userId);
    expect(io.send).toHaveBeenCalledWith({ to: email, message: expect.objectContaining({
      subject: "Your HAVEN password was changed", text: expect.stringContaining("Front Desk"),
    }) });
    if (role === "front_desk") {
      expect(io.send).toHaveBeenCalledTimes(1);
      expect(io.fetch).toHaveBeenCalledTimes(3);
      return;
    }
    expect(Object.fromEntries(url(3).searchParams)).toMatchObject({
      role: "in.(owner,admin)", active: "eq.true", account_status: "eq.active", id: "neq." + userId,
    });
    expect(io.send.mock.calls.map(([mail]) => mail.to).sort()).toEqual(["admin@example.invalid", "owner@example.invalid", email]);
    for (const [{ to, message }] of io.send.mock.calls) {
      expect(JSON.stringify(message)).not.toContain(token);
      expect(JSON.stringify(message)).not.toMatch(/192\.0\.2\.12|123456|\/recover\//);
      if (to === email) continue;
      expect(message.text).toContain(email);
      expect(message.text).toContain(role);
      expect(message.text).toMatch(/\d+:\d{2}.*Manila/);
      expect(message.text).toContain("If this was not expected, suspend the account in Admin > Users");
    }
  });

  it("sends nothing if the RPC rejects a link after the precheck", async () => {
    reply([{ id: "grant" }]);
    reply({ message: "RECOVERY_TOKEN_INVALID" }, 400);
    reply(null);
    expect((await finish()).status).toBe(409);
    expect(io.later).toHaveLength(0);
    expect(io.send).not.toHaveBeenCalled();
  });

  it("uses only the configured origin in emailed production links", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", "https://haven.example.invalid/api/auth/");
    expect((await verifyStaff()).status).toBe(200);
    const { message } = io.send.mock.calls[0][0];
    expect(message.text).toMatch(/https:\/\/haven\.example\.invalid\/recover\/[a-f0-9]{64}/);
    expect(message.html).toContain('href="https://haven.example.invalid/recover/');
    expect(message.text + message.html).not.toContain("untrusted.invalid");
  });

  it.each([undefined, "bad-url", "http://hotel.example.invalid"])("fails closed in production for origin %s", async origin => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", origin);
    expect((await verifyStaff()).status).toBe(503);
    expect(io.send).not.toHaveBeenCalled();
    expect(io.fetch).toHaveBeenCalledTimes(3);
  });

  it("allows the request origin in development without NEXTAUTH_URL", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXTAUTH_URL", undefined);
    expect((await verifyStaff()).status).toBe(200);
    expect(io.send.mock.calls[0][0].message.text).toContain("https://untrusted.invalid/recover/");
  });

  it.each(["admin", "owner"])("lets an active %s sign only an existing legacy selfie for 60 seconds", async role => {
    io.session.mockResolvedValue({ user: { id: userId, role } });
    const read = () => selfie(new Request("https://hotel.example.invalid"), { params: Promise.resolve({ id: "log" }) });
    const actor = [{ id: userId, active: true, role, recovery_required: false }];
    reply(actor);
    reply([{ selfie_url: null }]);
    expect((await read()).status).toBe(404);
    expect(io.fetch).toHaveBeenCalledTimes(2);
    reply(actor);
    reply([{ selfie_url: "recovery-selfies/old.png" }]);
    reply({ signedURL: "/object/sign/recovery-selfies/old.png" });
    expect((await read()).status).toBe(200);
    expect(url(4).pathname).toBe("/storage/v1/object/sign/recovery-selfies/recovery-selfies/old.png");
    expect(JSON.parse(io.fetch.mock.calls[4][1].body)).toMatchObject({ expiresIn: 60 });
  });
});
