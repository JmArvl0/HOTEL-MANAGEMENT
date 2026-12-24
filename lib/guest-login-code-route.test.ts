import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as requestCode } from "@/app/api/auth/email-code/route";
import { POST as verifyCode } from "@/app/api/auth/email-code/verify/route";
import { GET as passwordStatus, PATCH as changePassword, POST as createPassword } from "@/app/api/account/password/route";
import { hash } from "bcryptjs";

const state = vi.hoisted(() => ({
  session: vi.fn(), rpc: vi.fn(), send: vi.fn(), budget: vi.fn(), cookie: vi.fn(), smtp: true,
  account: null as Record<string, unknown> | null, updated: null as Record<string, unknown> | null,
  later: [] as (() => unknown)[], calls: [] as unknown[][],
}));
vi.mock("next-auth", () => ({ getServerSession: state.session }));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("next/server", async original => ({ ...await original<typeof import("next/server")>(), after: (task: () => unknown) => { state.later.push(task); } }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: state.rpc, from: (table: string) => {
  let writing = false;
  const chain: Record<string, unknown> = {
    single: async () => ({ data: state.account, error: null }),
    maybeSingle: async () => ({ data: writing ? state.updated : state.account, error: null }),
    then: (done: (value: unknown) => unknown) => Promise.resolve({ error: null }).then(done),
  };
  for (const name of ["select", "eq", "is", "update", "insert"]) chain[name] = (...args: unknown[]) => {
    if (name === "update") writing = true;
    state.calls.push([table, name, ...args]);
    return chain;
  };
  return chain;
} } }));
vi.mock("@/lib/auth-request-budget", () => ({ authRequestBudget: state.budget }));
vi.mock("@/lib/otp-transport", () => ({ smtpConfigured: () => state.smtp, sendAccountEmail: state.send }));
vi.mock("@/lib/otp-flow", () => ({ setFullSessionCookie: state.cookie }));
vi.mock("@/lib/security-policy", () => ({
  getSecurityPolicy: async () => ({ otpTtlSeconds: 300, otpResendCooldownSeconds: 60, otpMaxAttempts: 5 }), otpTtlMinutes: () => 5,
}));

const post = (body: object) => new Request("https://hotel.example.invalid/api", { method: "POST", body: JSON.stringify(body) });
const guest = { email: "ava@example.invalid", role: "guest", active: true, recovery_required: false };
const finishLater = async () => { for (const task of state.later.splice(0)) await task(); };
const passwords = { newPassword: "Example-Guest42", confirmPassword: "Example-Guest42" };
const signIn = (minutesAgo: number, user = {}) => state.session.mockResolvedValue({ signedInAt: Date.now() - minutesAgo * 60_000, user: { id: "guest-1", role: "guest", ...user } });

beforeEach(() => {
  vi.stubEnv("OTP_HASH_SECRET", "unit-test-secret");
  Object.assign(state, { smtp: true, account: guest, updated: { id: "guest-1" }, later: [], calls: [] });
  state.session.mockReset().mockResolvedValue(null);
  state.rpc.mockReset().mockResolvedValue({ data: { expiresAt: "2026-12-13T10:05:00Z", resendAvailableAt: "2026-12-13T10:01:00Z" }, error: null });
  state.send.mockReset().mockResolvedValue({ ok: true });
  state.budget.mockReset().mockResolvedValue("allowed");
  state.cookie.mockReset();
});

describe("asking for a guest sign-in code", () => {
  it("emails a guest a code and never returns it", async () => {
    const body = await (await requestCode(post({ email: " Ava@Example.invalid " }))).json();
    expect(state.send).not.toHaveBeenCalled();
    await finishLater();
    const sent = state.send.mock.calls[0][0];
    const code = /\b\d{6}\b/.exec(sent.message.text)![0];
    expect(sent.to).toBe("ava@example.invalid");
    expect(sent.message.subject).toContain("sign-in code");
    expect(JSON.stringify([body, state.rpc.mock.calls])).not.toContain(code);
    expect(state.rpc).toHaveBeenCalledWith("guest_email_code_issue", expect.objectContaining({ p_purpose: "guest_login", p_email: "ava@example.invalid" }));
    expect(state.cookie).not.toHaveBeenCalled();
  });

  it.each([
    ["no account", null], ["a manager", { ...guest, role: "manager" }], ["the owner", { ...guest, role: "owner" }],
    ["a suspended guest", { ...guest, active: false }], ["a recovery-locked guest", { ...guest, recovery_required: true }],
  ])("answers %s exactly like a guest, and sends nothing", async (_, account) => {
    const known = await requestCode(post({ email: "ava@example.invalid" }));
    const knownBody = await known.json();
    state.later = []; state.account = account;
    const response = await requestCode(post({ email: "ava@example.invalid" }));
    const body = await response.json();
    expect(response.status).toBe(known.status);
    expect({ ...body, challengeId: "" }).toEqual({ ...knownBody, challengeId: "" });
    await finishLater();
    expect(state.send).not.toHaveBeenCalled();
  });

  it.each([["limited", 429], ["unavailable", 503]])("stops when the request budget is %s", async (budget, status) => {
    state.budget.mockResolvedValue(budget);
    expect((await requestCode(post({ email: "ava@example.invalid" }))).status).toBe(status);
    expect(state.budget).toHaveBeenCalledWith("guest_login", "ava@example.invalid", expect.anything());
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("refuses a bad address, explains the wait, and stays closed without email delivery", async () => {
    expect((await requestCode(post({ email: "nope" }))).status).toBe(400);
    state.rpc.mockResolvedValue({ data: null, error: { message: "OTP_RESEND_COOLDOWN" } });
    expect(await (await requestCode(post({ email: "ava@example.invalid" }))).json()).toMatchObject({ error: "Please wait before requesting a new code." });
    state.smtp = false;
    expect((await requestCode(post({ email: "ava@example.invalid" }))).status).toBe(503);
  });

  it("cancels a code that could not be delivered", async () => {
    state.send.mockResolvedValue({ ok: false });
    const { challengeId } = await (await requestCode(post({ email: "ava@example.invalid" }))).json();
    await finishLater();
    expect(state.calls).toContainEqual(["auth_otp_challenges", "update", { invalidated_at: expect.any(String) }]);
    expect(state.calls).toContainEqual(["auth_otp_challenges", "eq", "id", challengeId]);
  });
});

describe("signing in with the code", () => {
  const entry = { challengeId: "05fd8571-ff9b-4368-a3a7-1419c953842e", code: "123456" };
  it("opens a guest session for the account the database matched", async () => {
    state.rpc.mockResolvedValue({ data: { userId: "guest-9", email: "ava@example.invalid", name: "Ava", authVersion: 3 }, error: null });
    expect(await (await verifyCode(post({ ...entry, userId: "owner-1", role: "owner" }))).json()).toEqual({ ok: true });
    expect(state.cookie).toHaveBeenCalledWith({}, expect.objectContaining({ id: "guest-9", role: "guest", authVersion: 3, persistent: false }));
    expect(JSON.stringify(state.rpc.mock.calls)).not.toMatch(/123456|owner-1/);
  });

  it.each([
    ["OTP_INCORRECT", 401, "CODE_INCORRECT"], ["OTP_EXPIRED", 401, "CODE_SPENT"], ["OTP_TOO_MANY_ATTEMPTS", 403, "CODE_SPENT"], ["OTP_NOT_FOUND", 403, "CODE_SPENT"],
  ])("gives no session for %s", async (verdict, status, code) => {
    state.rpc.mockResolvedValue({ data: { error: verdict }, error: null });
    const response = await verifyCode(post(entry));
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
    expect(state.cookie).not.toHaveBeenCalled();
  });

  it("gives no session for a malformed code or a database error", async () => {
    expect((await verifyCode(post({ ...entry, code: "12345" }))).status).toBe(400);
    state.rpc.mockResolvedValue({ data: null, error: { message: "private SQL details" } });
    const failed = await verifyCode(post(entry));
    expect(failed.status).toBe(503);
    expect(JSON.stringify(await failed.json())).not.toContain("private SQL");
    expect(state.cookie).not.toHaveBeenCalled();
  });
});

it("identifies an incorrect current password and leaves the account unchanged", async () => {
  signIn(1);
  state.account = { ...guest, password_hash: await hash(crypto.randomUUID(), 4) };
  const response = await changePassword(new Request("https://hotel.example.invalid/api/account/password", {
    method: "PATCH", body: JSON.stringify({ ...passwords, currentPassword: crypto.randomUUID() }),
  }));
  expect(response.status).toBe(400);
  expect((await response.json()).fields).toEqual({ currentPassword: "Current password is incorrect." });
  expect(state.calls.some(([, method]) => method === "update")).toBe(false);
});

it("stops repeated password guesses before checking the password", async () => {
  signIn(1);
  state.account = { ...guest, password_hash: await hash(passwords.newPassword, 4) };
  const attempt = () => changePassword(new Request("https://hotel.example.invalid/api/account/password", {
    method: "PATCH", body: JSON.stringify({ ...passwords, currentPassword: passwords.newPassword }),
  }));
  state.budget.mockResolvedValueOnce("limited");
  expect((await attempt()).status).toBe(429);
  state.budget.mockResolvedValueOnce("unavailable");
  expect((await attempt()).status).toBe(503);
  expect(state.budget).toHaveBeenCalledWith("login", expect.stringMatching(/^password-change:/), expect.anything());
  expect(state.calls.some(([, method]) => method === "update")).toBe(false);
});

describe("creating the first password", () => {
  it("saves a hash for a recently signed-in guest who has none", async () => {
    signIn(14);
    expect((await createPassword(post(passwords))).status).toBe(200);
    const saved = state.calls.find(call => call[0] === "user_accounts" && call[1] === "update")![2] as { password_hash: string };
    expect(saved.password_hash).toMatch(/^\$2[aby]\$12\$/);
    expect(state.calls).toContainEqual(["user_accounts", "is", "password_hash", null]);
    expect(state.calls).toContainEqual(["user_accounts", "eq", "role", "guest"]);
    expect(state.calls).toContainEqual(["audit_logs", "insert", expect.objectContaining({ action: "create_own_password" })]);
  });

  it("asks for a new code when the sign-in is older than 15 minutes or has no time", async () => {
    signIn(16);
    const response = await createPassword(post(passwords));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "CODE_REQUIRED" });
    state.session.mockResolvedValue({ user: { id: "guest-1", role: "guest" } });
    expect((await createPassword(post(passwords))).status).toBe(403);
    expect(state.calls).toEqual([]);
  });

  it("never replaces an existing password", async () => {
    signIn(1); state.updated = null;
    const response = await createPassword(post(passwords));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "PASSWORD_EXISTS" });
  });

  it("refuses staff, visitors, pending sign-ins and mismatched passwords", async () => {
    expect((await createPassword(post(passwords))).status).toBe(401);
    for (const user of [{ role: "manager" }, { disabled: true }, { otpPending: true }]) {
      signIn(1, user);
      expect((await createPassword(post(passwords))).status).toBe(401);
      expect((await passwordStatus()).status).toBe(401);
    }
    signIn(1);
    expect((await createPassword(post({ ...passwords, confirmPassword: "something else" }))).status).toBe(400);
    expect(state.calls).toEqual([]);
  });

  it("tells the guest's page whether a password exists without exposing it", async () => {
    signIn(60);
    state.account = { email: "ava@example.invalid", password_hash: null };
    expect(await (await passwordStatus()).json()).toEqual({ hasPassword: false, email: "ava@example.invalid" });
    state.account = { email: "ava@example.invalid", password_hash: "secret-hash" };
    expect(await (await passwordStatus()).json()).toEqual({ hasPassword: true, email: "ava@example.invalid" });
  });
});
