// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginForm from "./login-form";
import { GuestPassword } from "@/components/account/create-password";
import { GuestAccountCard } from "@/components/booking/guest-account-card";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const signIn = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next-auth/react", () => ({ signIn, signOut: vi.fn(), useSession: () => ({ update: vi.fn() }), getSession: async () => ({ user: {} }) }));

const later = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
const sent = { body: { challengeId: "challenge-1", expiresAt: later(300), resendAvailableAt: later(60) } };
type Reply = { status?: number; body: object };
let replies: Record<string, Reply[]>;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const reply = replies[`${init?.method ?? "GET"} ${url}`]?.shift();
  if (!reply) throw new Error(`unexpected ${init?.method} ${url}`);
  return Response.json(reply.body, { status: reply.status ?? 200 });
});
const sentTo = (url: string) => fetchMock.mock.calls.filter(call => call[0] === url && call[1]?.method === "POST").map(call => JSON.parse(String(call[1]!.body)));
const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const storage = new Map<string, string>();

beforeEach(() => {
  replies = {}; storage.clear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("login page", () => {
  it("signs a guest in with an emailed code and no password", async () => {
    replies = { "POST /api/auth/email-code": [sent], "POST /api/auth/email-code/verify": [
      { status: 401, body: { error: "The verification code is incorrect.", code: "CODE_INCORRECT" } }, { body: { ok: true } }] };
    render(<LoginForm callbackUrl="/account" />);
    click(/Email me a code/);
    expect(screen.getByRole("heading", { name: "Log in with a code" })).toBeTruthy();
    expect(screen.queryByLabelText("Password")).toBeNull();
    type(/Email address/, "Ava@example.invalid");
    click(/Email me a code/);
    // Neutral: the page must not confirm that the address has an account.
    expect((await screen.findByText(/can log in with a code/)).textContent).toContain("If ava@example.invalid");
    type("6-digit code", "111111"); click(/^Log in/);
    await screen.findByText("The verification code is incorrect.");
    type("6-digit code", "123456"); click(/^Log in/);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/account"));
    expect(sentTo("/api/auth/email-code/verify")[1]).toEqual({ challengeId: "challenge-1", code: "123456" });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("keeps the email when switching to the code and back", async () => {
    render(<LoginForm callbackUrl="/account" />);
    type(/Email address/, "ava@example.invalid");
    const opener = screen.getByRole("button", { name: /Email me a code/ });
    fireEvent.click(opener);
    // Reusing this element as the other form's submit button made browsers submit it at once.
    expect(opener.isConnected).toBe(false);
    expect((screen.getByLabelText(/Email address/) as HTMLInputElement).value).toBe("ava@example.invalid");
    expect(screen.queryByLabelText("Password")).toBeNull();
    click(/Use my password/);
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
    expect(sentTo("/api/auth/email-code")).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stops at a bad address and shows the request limit", async () => {
    replies = { "POST /api/auth/email-code": [{ status: 429, body: { error: "Too many codes requested. Try again in an hour, or sign in with your password." } }] };
    render(<LoginForm callbackUrl="/account" />);
    click(/Email me a code/);
    type(/Email address/, "nope"); click(/Email me a code/);
    await screen.findByText("Please enter a valid email address.");
    expect(fetchMock.mock.calls.some(call => call[0] === "/api/auth/email-code")).toBe(false);
    type(/Email address/, "ava@example.invalid"); click(/Email me a code/);
    await screen.findByText(/Too many codes requested/);
  });

  it.each(["/manager_dashboard", "/account"])("opens on the password for %s and never mentions staff", (callbackUrl) => {
    const { container } = render(<LoginForm callbackUrl={callbackUrl} />);
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(container.textContent).not.toMatch(/staff/i);
    click(/Email me a code/);
    expect(container.textContent).not.toMatch(/staff/i);
  });
});

describe("optional password", () => {
  const fill = () => { type(/^New password/, "Example-Guest42"); type(/^Confirm new password/, "Example-Guest42"); };

  it("offers Create or Change depending on the account", async () => {
    replies = { "GET /api/account/password": [{ body: { hasPassword: true, email: "ava@example.invalid" } }, { body: { hasPassword: false, email: "ava@example.invalid" } }] };
    render(<GuestPassword />);
    await screen.findByLabelText("Current password");
    cleanup();
    render(<GuestPassword />);
    await screen.findByRole("button", { name: /Create password/ });
    expect(screen.queryByLabelText("Current password")).toBeNull();
  });

  it("asks for a fresh code after an older sign-in, then saves the password already typed", async () => {
    replies = { "GET /api/account/password": [{ body: { hasPassword: false, email: "ava@example.invalid" } }],
      "POST /api/account/password": [{ status: 403, body: { error: "Enter a new email code to create your password.", code: "CODE_REQUIRED" } }, { body: { ok: true } }],
      "POST /api/auth/email-code": [sent], "POST /api/auth/email-code/verify": [{ body: { ok: true } }] };
    render(<GuestPassword />);
    await screen.findByRole("button", { name: /Create password/ });
    fill(); click(/Create password/);
    await screen.findByText(/You signed in a while ago/);
    type("6-digit code", "123456"); click(/Confirm and create password/);
    await screen.findByText(/Password created/);
    expect(sentTo("/api/auth/email-code")).toEqual([{ email: "ava@example.invalid" }]);
    expect(sentTo("/api/account/password")[1]).toEqual({ newPassword: "Example-Guest42", confirmPassword: "Example-Guest42" });
  });

  it("shows the booking card only without a password, and keeps the success message after refresh", async () => {
    replies = { "POST /api/account/password": [{ body: { ok: true } }] };
    const view = render(<GuestAccountCard reservationId="r1" email={null} />);
    expect(view.container.textContent).toBe("");
    view.rerender(<GuestAccountCard reservationId="r1" email="ava@example.invalid" />);
    await screen.findByText("Your guest account is ready!");
    click(/Create password/); fill(); click(/Create password/);
    await screen.findByText(/Password created/);
    view.rerender(<GuestAccountCard reservationId="r1" email={null} />);
    expect(screen.getByText(/Password created/)).toBeTruthy();
  });

  it("remembers Maybe later for that booking only", async () => {
    render(<GuestAccountCard reservationId="r1" email="ava@example.invalid" />);
    fireEvent.click(await screen.findByRole("button", { name: "Maybe later" }));
    expect(screen.getByText(/anytime from your profile/)).toBeTruthy();
    cleanup();
    expect(render(<GuestAccountCard reservationId="r1" email="ava@example.invalid" />).container.textContent).toBe("");
    cleanup();
    render(<GuestAccountCard reservationId="r2" email="ava@example.invalid" />);
    await screen.findByText("Your guest account is ready!");
  });
});
