import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPasswordResetOtpEmail, buildRecoveryLinkEmail, maskEmail } from "@/lib/otp-email";

const migration = readFileSync("supabase/migrations/20261022010000_password_reset_audit.sql", "utf8").replace(/\r\n/g, "\n");
const recoverRoute = readFileSync("app/api/recover/[token]/route.ts", "utf8");
const recoverPage = readFileSync("app/recover/[token]/page.tsx", "utf8");
const withoutSelfie = readFileSync("supabase/migrations/20261213050000_recovery_without_selfie.sql", "utf8");
const requestRoute = readFileSync("app/api/password-reset/request/route.ts", "utf8");
const verifyRoute = readFileSync("app/api/password-reset/verify/route.ts", "utf8");
const adminSelfieRoute = readFileSync("app/api/admin/password-resets/[id]/selfie/route.ts", "utf8");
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
    expect(requestRoute).toContain("return publicJson({ ok: true, masked: maskEmail(email), challengeId })");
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
    expect(adminDataRoute).toContain("has_selfie");
    expect(adminDataRoute).toContain("password_reset_logs");
  });
  it("returns an empty list when the ledger table is not yet deployed", () => {
    expect(adminDataRoute).toContain('error.code==="42P01"');
    expect(adminDataRoute).toContain("return publicJson({data:[]})");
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
