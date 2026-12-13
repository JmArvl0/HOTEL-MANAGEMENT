import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as requestCode } from "@/app/api/booking/email-code/route";
import { POST as verifyCode } from "@/app/api/booking/email-code/verify/route";

const state = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), update: vi.fn(), send: vi.fn(), budget: vi.fn(), cookie: vi.fn(), smtp: true }));
vi.mock("next-auth", () => ({ getServerSession: state.auth }));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("next/server", async original => ({ ...await original<typeof import("next/server")>(), after: (task: () => unknown) => task() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: state.rpc, from: () => ({ update: (value: object) => ({ eq: (_: string, id: string) => state.update(value, id) }) }) } }));
vi.mock("@/lib/auth-request-budget", () => ({ authRequestBudget: state.budget }));
vi.mock("@/lib/otp-transport", () => ({ smtpConfigured: () => state.smtp, sendAccountEmail: state.send }));
vi.mock("@/lib/otp-flow", () => ({ setFullSessionCookie: state.cookie }));
vi.mock("@/lib/security-policy", () => ({
  getSecurityPolicy: async () => ({ otpTtlSeconds: 300, otpResendCooldownSeconds: 60, otpMaxAttempts: 5 }), otpTtlMinutes: () => 5,
}));

const details = {
  roomId: "room-1", roomType: "King", checkIn: "2026-12-20", checkOut: "2026-12-22", guests: 2,
  firstName: "Ava", lastName: "Guest", email: "Ava@Example.invalid", mobile: "+639171234567", address: "Sample address", expectedArrival: "15:00",
};
const confirmation = { challengeId: "05fd8571-ff9b-4368-a3a7-1419c953842e", code: "123456", firstName: "Ava", lastName: "Guest", mobile: "+639171234567" };
const post = (body: object) => new Request("https://hotel.example.invalid/api/booking/email-code", { method: "POST", body: JSON.stringify(body) });
const signedIn = (role: string, extra = {}) => state.auth.mockResolvedValue({ user: { id: "user-1", role, ...extra } });

beforeEach(() => {
  vi.stubEnv("OTP_HASH_SECRET", "unit-test-secret");
  state.smtp = true;
  state.auth.mockReset().mockResolvedValue(null);
  state.rpc.mockReset().mockResolvedValue({ data: { expiresAt: "2026-12-13T10:05:00Z", resendAvailableAt: "2026-12-13T10:01:00Z" }, error: null });
  state.update.mockReset().mockResolvedValue({ error: null });
  state.send.mockReset().mockResolvedValue({ ok: true });
  state.budget.mockReset().mockResolvedValue("allowed");
  state.cookie.mockReset();
});

describe("asking for a booking code", () => {
  it("emails the code without returning it or signing anyone in", async () => {
    const response = await requestCode(post(details));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["challengeId", "expiresAt", "resendAvailableAt"]);
    const sent = state.send.mock.calls[0][0];
    const code = /\b\d{6}\b/.exec(sent.message.text)![0];
    expect(sent.to).toBe("ava@example.invalid");
    expect(JSON.stringify([body, state.rpc.mock.calls])).not.toContain(code);
    expect(state.rpc).toHaveBeenCalledWith("guest_email_code_issue", expect.objectContaining({ p_purpose: "booking", p_email: "ava@example.invalid", p_challenge_id: body.challengeId, p_ttl_seconds: 300, p_cooldown_seconds: 60 }));
    expect(state.cookie).not.toHaveBeenCalled();
  });

  it("checks the whole form before using a code", async () => {
    const response = await requestCode(post({ ...details, address: "" }));
    expect(response.status).toBe(400);
    expect((await response.json()).fields).toHaveProperty("address");
    expect(state.budget).not.toHaveBeenCalled();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it.each([["limited", 429], ["unavailable", 503]])("stops when the request budget is %s", async (budget, status) => {
    state.budget.mockResolvedValue(budget);
    expect((await requestCode(post(details))).status).toBe(status);
    expect(state.budget).toHaveBeenCalledWith("booking", "ava@example.invalid", expect.anything());
    expect(state.send).not.toHaveBeenCalled();
  });

  it("explains the resend wait", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "OTP_RESEND_COOLDOWN" } });
    const response = await requestCode(post(details));
    expect(response.status).toBe(429);
    expect((await response.json()).error).toBe("Please wait before requesting a new code.");
  });

  it("cancels a code that could not be delivered", async () => {
    state.send.mockResolvedValue({ ok: false });
    const response = await requestCode(post(details));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: "We couldn't send the code. Check your email address and try again.", outcome: "rejected" });
    expect(state.update).toHaveBeenCalledWith({ invalidated_at: expect.any(String) }, state.rpc.mock.calls[0][1].p_challenge_id);
  });

  it("stays closed when email delivery is not set up", async () => {
    state.smtp = false;
    expect((await requestCode(post(details))).status).toBe(503);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("skips the code for a signed-in guest and refuses staff", async () => {
    signedIn("guest");
    expect(await (await requestCode(post(details))).json()).toEqual({ verified: true });
    signedIn("manager");
    expect((await requestCode(post(details))).status).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("makes a disabled session prove the email like any visitor", async () => {
    signedIn("guest", { disabled: true });
    expect(await (await requestCode(post(details))).json()).toHaveProperty("challengeId");
  });
});

describe("confirming a booking code", () => {
  const account = { userId: "guest-9", email: "ava@example.invalid", name: "Ava Guest", authVersion: 3, created: false };

  it("signs in the account the database matched to the verified email", async () => {
    state.rpc.mockResolvedValue({ data: account, error: null });
    const response = await verifyCode(post({ ...confirmation, email: "someone-else@example.invalid", userId: "owner-1" }));
    expect(await response.json()).toEqual({ ok: true });
    expect(state.cookie).toHaveBeenCalledWith({}, expect.objectContaining({ id: "guest-9", role: "guest", authVersion: 3, persistent: false }));
    const [name, args] = state.rpc.mock.calls[0];
    expect(name).toBe("booking_email_code_verify");
    expect(args).toMatchObject({ p_challenge_id: confirmation.challengeId, p_max_attempts: 5, p_first_name: "Ava", p_phone: "+639171234567" });
    expect(args).not.toHaveProperty("p_password_hash");
    expect(JSON.stringify(args)).not.toMatch(/123456"|someone-else|owner-1/);
  });

  it("tells the owner when an unconfirmed account lost its old password, and only then", async () => {
    state.rpc.mockResolvedValue({ data: { ...account, passwordRemoved: true }, error: null });
    await verifyCode(post(confirmation));
    expect(state.send).toHaveBeenCalledWith({ to: "ava@example.invalid", message: expect.objectContaining({ subject: "Your HAVEN password was removed" }) });
    state.send.mockClear();
    state.rpc.mockResolvedValue({ data: account, error: null });
    await verifyCode(post(confirmation));
    expect(state.send).not.toHaveBeenCalled();
  });

  it.each([
    ["OTP_INCORRECT", 401, "CODE_INCORRECT", "The verification code is incorrect."],
    ["OTP_EXPIRED", 401, "CODE_SPENT", "This verification code has expired. Request a new code."],
    ["OTP_TOO_MANY_ATTEMPTS", 403, "CODE_SPENT", "This code no longer works. Request a new code."],
    ["OTP_NOT_FOUND", 403, "CODE_SPENT", "This code no longer works. Request a new code."],
    ["BOOKING_ACCOUNT_NOT_GUEST", 403, "EMAIL_REFUSED", "This email can't be used for guest bookings. Use a different email."],
    ["BOOKING_ACCOUNT_UNAVAILABLE", 403, "EMAIL_REFUSED", "This account is unavailable. Contact Front Desk for help with your booking."],
  ])("gives no session for %s", async (verdict, status, code, error) => {
    state.rpc.mockResolvedValue({ data: { error: verdict }, error: null });
    const response = await verifyCode(post(confirmation));
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code, error });
    expect(state.cookie).not.toHaveBeenCalled();
  });

  it("gives no session for a malformed code, a database error, or a staff browser", async () => {
    expect((await verifyCode(post({ ...confirmation, code: "12345" }))).status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
    state.rpc.mockResolvedValue({ data: null, error: { message: "private SQL details" } });
    const failed = await verifyCode(post(confirmation));
    expect(failed.status).toBe(503);
    expect(JSON.stringify(await failed.json())).not.toContain("private SQL");
    signedIn("front_desk");
    expect((await verifyCode(post(confirmation))).status).toBe(403);
    expect(state.cookie).not.toHaveBeenCalled();
  });
});
