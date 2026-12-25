// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RegisterForm } from "./register-form";
import { ForgotPasswordForm } from "./forgot-password-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ getSession: vi.fn(), signIn: vi.fn() }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("registration recovers from a rejected fetch and associates the next server error with its field", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json({
    error: "Please enter a valid email address.", field: "email", fields: { email: "Please enter a valid email address." },
  }, { status: 400 }));
  vi.stubGlobal("fetch", fetch);
  const { container } = render(<RegisterForm callbackUrl="/account" />);
  for (const [name, value] of Object.entries({ firstName: "Ava", lastName: "Reyes", email: "ava@example.invalid",
    password: "Fixture-example9", confirmPassword: "Fixture-example9" })) {
    fireEvent.change(container.querySelector('[name="' + name + '"]')!, { target: { value } });
  }
  fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "09171234567" } });
  fireEvent.submit(container.querySelector("form")!);
  expect(screen.getByRole("heading").textContent).toBe("Choose a password");
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.submit(container.querySelector("form")!);
  await screen.findByRole("alert");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ firstName: "Ava", phone: "+639171234567", email: "ava@example.invalid", password: "Fixture-example9" });
  expect((screen.getByRole("button", { name: "Create account" }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.submit(container.querySelector("form")!);
  await screen.findByText("Please enter a valid email address.");
  // The email is on the first step, so the form goes back to it.
  expect(screen.getByRole("heading").textContent).toBe("Create your account");
  const email = container.querySelector('[name="email"]')!;
  expect(email.getAttribute("aria-invalid")).toBe("true");
  expect(email.getAttribute("aria-describedby")).toBe("register-field-email-error");
  await waitFor(() => expect(document.activeElement).toBe(email));
});

it("password reset releases its busy state when the network rejects the request", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const { container } = render(<ForgotPasswordForm loginHref="/login" />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "ava@example.invalid" } });
  fireEvent.submit(container.querySelector("form")!);
  await screen.findByRole("alert");
  expect((screen.getByRole("button", { name: /Send code/ }) as HTMLButtonElement).disabled).toBe(false);
});

async function verifyReset(next?: string) {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true, challengeId: "reset-session", masked: "a***@example.invalid",
      expiresAt: new Date(Date.now() + 300_000).toISOString(), resendAvailableAt: new Date(Date.now() + 65_000).toISOString() }))
    .mockResolvedValueOnce(Response.json({ ok: true, next }));
  vi.stubGlobal("fetch", fetch);
  render(<ForgotPasswordForm loginHref="/login?callbackUrl=%2Fbooking&booking=1" />);
  fireEvent.change(screen.getByLabelText("Account email"), { target: { value: "ava@example.invalid" } });
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
  fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "123456" } });
  expect((screen.getByRole("button", { name: /Send a new code in 1:0/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
  return fetch;
}

it("takes verified guests straight to a new password, keeps booking context and checks confirmation", async () => {
  const send = await verifyReset("password");
  const password = await screen.findByLabelText("New password");
  expect(screen.queryByText(/selfie/i)).toBeNull();
  const value = "Aa9!" + crypto.randomUUID();
  fireEvent.change(password, { target: { value } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect(screen.getByRole("alert").textContent).toMatch(/same password/);
  expect(send).toHaveBeenCalledTimes(2);
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value } });
  send.mockResolvedValueOnce(Response.json({ok: true}));
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  const link = await screen.findByRole("link", { name: "Log in" });
  expect(link.getAttribute("href")).toBe("/login?callbackUrl=%2Fbooking&booking=1");
  expect(send.mock.calls[2][0]).toBe("/api/password-reset/complete");
  expect(Object.keys(JSON.parse(send.mock.calls[2][1].body)).sort()).toEqual(["challengeId", "confirmPassword", "password"]);
  expect(screen.queryByLabelText("New password")).toBeNull();
});

it("offers a fresh code without retaining passwords after the reset session expires", async () => {
  const send = await verifyReset("password");
  const field = await screen.findByLabelText("New password");
  const value = "Aa9!" + crypto.randomUUID();
  fireEvent.change(field, { target: { value } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value } });
  send.mockResolvedValueOnce(Response.json({error:"expired"}, {status:409}));
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/expired/);
  expect((screen.getByLabelText("Account email") as HTMLInputElement).value).toBe("ava@example.invalid");
  expect(screen.queryByLabelText("New password")).toBeNull();
});

it("points staff to their emailed one-time link", async () => {
  await verifyReset();
  await screen.findByRole("heading", { name: "Check your email" });
  const status = screen.getByRole("status").textContent;
  expect(status).toMatch(/one-time reset link/);
  expect(status).not.toMatch(/selfie/i);
  expect(screen.queryByLabelText("New password")).toBeNull();
});
