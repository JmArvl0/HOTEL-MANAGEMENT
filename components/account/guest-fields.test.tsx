// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NewPasswordFields } from "./guest-password-fields";
import { PasswordForm, ProfileForm } from "./account-forms";

vi.mock("next-auth/react", () => ({ useSession: () => ({ update: vi.fn() }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const defaults = {name: "Example Guest", email: "guest@example.invalid", address: "", nationality: "", mobile: "+639170000000"};

it("uses the sign-up phone picker without making a profile number mandatory", () => {
  const { container } = render(<ProfileForm defaults={defaults} />);
  const phone = screen.getByLabelText("Mobile number") as HTMLInputElement;
  const value = () => new FormData(container.querySelector("form")!).get("mobile");
  expect(phone.value).toBe("9170000000");
  expect(screen.getByRole("button", { name: /Country calling code, Philippines/ })).toBeTruthy();
  fireEvent.change(phone, { target: { value: "+63 917 000 0000" } });
  expect(value()).toBe("+639170000000");
  fireEvent.change(phone, { target: { value: "123" } });
  expect(phone.checkValidity()).toBe(false);
  fireEvent.change(phone, { target: { value: "" } });
  expect(phone.checkValidity()).toBe(true);
  expect(value()).toBe("");
});

it("discards edits back to the last save including a changed international number", async () => {
  const patch = vi.fn<typeof fetch>(async () => Response.json({ ok: true, data: { name: "New Guest" } }));
  vi.stubGlobal("fetch", patch);
  render(<ProfileForm defaults={defaults} />);
  const save = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
  const name = screen.getByLabelText("Full name") as HTMLInputElement;
  const phone = () => screen.getByLabelText("Mobile number") as HTMLInputElement;
  expect(save.disabled).toBe(true);
  expect(screen.getByText(defaults.email)).toBeTruthy();
  fireEvent.change(name, { target: { value: "New Guest" } });
  fireEvent.change(phone(), { target: { value: "+61412345678" } });
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  fireEvent.click(save);
  await screen.findByText(/Profile saved/);
  expect(save.disabled).toBe(true);
  expect(JSON.parse(String(patch.mock.calls[0][1]?.body))).toEqual({
    name: "New Guest", mobile: "+61412345678", address: "", nationality: "",
  });
  fireEvent.change(phone(), { target: { value: "" } });
  expect(screen.queryByText(/Profile saved/)).toBeNull();
  fireEvent.change(name, { target: { value: "Unfinished" } });
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(name.value).toBe("New Guest");
  expect(phone().value).toBe("412345678");
  expect(screen.getByRole("button", { name: /Country calling code, Australia/ })).toBeTruthy();
  expect(save.disabled).toBe(true);
  expect(patch).toHaveBeenCalledTimes(1);
});

it("ignores a phone country search, tracks a country change and can undo it", () => {
  render(<ProfileForm defaults={defaults} />);
  fireEvent.click(screen.getByRole("button", { name: /Country calling code, Philippines/ }));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Australia" } });
  expect(screen.queryByText("Unsaved changes")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Australia/ }));
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(screen.getByRole("button", { name: /Country calling code, Philippines/ })).toBeTruthy();
  expect(screen.queryByText("Unsaved changes")).toBeNull();
});

it("keeps the guest checklist next to the new password with independent visibility controls", () => {
  render(<PasswordForm guestPage />);
  const current = screen.getByLabelText("Current password") as HTMLInputElement;
  const next = screen.getByLabelText("New password") as HTMLInputElement;
  const match = screen.getByLabelText("Confirm new password");
  const checks = screen.getByLabelText("Password requirements");
  expect(next.compareDocumentPosition(checks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(checks.compareDocumentPosition(match) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const status = screen.getByRole("status");
  expect(match.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(next.getAttribute("aria-describedby")).toBe(checks.id);
  expect(match.getAttribute("aria-describedby")).toBe(status.id);
  expect(status.textContent).toBe("");
  expect(current.hasAttribute("aria-describedby")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Show new password" }));
  expect(next.type).toBe("text");
  expect(current.type).toBe("password");
  fireEvent.click(screen.getByRole("button", { name: "Hide new password" }));
  expect(next.type).toBe("password");
});

it("keeps one confirmation message below the guest field on submit and clears it on correction", () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  render(<PasswordForm guestPage />);
  const next = screen.getByLabelText("New password");
  const confirm = screen.getByLabelText("Confirm new password") as HTMLInputElement;
  const value = "Aa9!" + crypto.randomUUID();
  fireEvent.change(next, { target: { value } });
  fireEvent.change(confirm, { target: { value: value + "x" } });
  fireEvent.submit(confirm.form!);
  expect(send).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").id).toBe(confirm.getAttribute("aria-describedby"));
  expect(screen.queryByText("Passwords don’t match")).toBeNull();
  fireEvent.change(confirm, { target: { value } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Passwords match");
  fireEvent.change(next, { target: { value: value + "x" } });
  expect(confirm.getAttribute("aria-invalid")).toBe("true");
});

function submitPasswordChange(response: Response) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  render(<PasswordForm guestPage />);
  const current = screen.getByLabelText("Current password") as HTMLInputElement;
  const value = "Aa9!" + crypto.randomUUID();
  fireEvent.change(current, { target: { value: crypto.randomUUID() } });
  fireEvent.change(screen.getByLabelText("New password"), { target: { value } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  return current;
}

it("focuses the incorrect current password without repeating the error below matched inputs", async () => {
  const error = "Current password is incorrect.";
  const current = submitPasswordChange(Response.json({ error, fields: { currentPassword: error } }, { status: 400 }));
  await waitFor(() => expect(document.activeElement).toBe(current));
  expect(current.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByText(error).id).toBe(current.getAttribute("aria-describedby"));
  expect(screen.getByText("Passwords match")).toBeTruthy();
  fireEvent.change(current, { target: { value: crypto.randomUUID() } });
  expect(screen.queryByText(error)).toBeNull();
});

it("does not direct guests to highlighted fields for an unknown rejection without field errors", async () => {
  submitPasswordChange(Response.json({ error: "Unrecognized response" }, { status: 400 }));
  expect((await screen.findByRole("alert")).textContent).toBe("Unable to change your password.");
});

it("preserves the unconfirmed outcome on an interrupted password change", async () => {
  submitPasswordChange(new Response("", { status: 503 }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/Could not confirm the password change/);
});

it("checks both fields live and enforces the shared password rules", () => {
  render(<form><NewPasswordFields fields={{}} prefix="account" /></form>);
  const password = screen.getByLabelText("New password") as HTMLInputElement;
  const confirm = screen.getByLabelText("Confirm new password");
  const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
  type(password, "a long passphrase");
  expect(password.checkValidity()).toBe(false);
  expect(screen.getByText("Uppercase letter").getAttribute("data-met")).toBe("false");
  type(password, "Example-Guest42");
  expect(screen.getByText("Uppercase letter").getAttribute("data-met")).toBe("true");
  expect(password.checkValidity()).toBe(true);
  expect(screen.getByText("Requirements met")).toBeTruthy();
  expect(screen.getByText("5 / 5")).toBeTruthy();
  expect(screen.getByText("Special character").getAttribute("data-met")).toBe("true");
  type(confirm, "Example");
  expect(screen.getByRole("status").textContent).toBe("Keep typing to confirm");
  expect(confirm.hasAttribute("aria-invalid")).toBe(false);
  fireEvent.blur(confirm);
  expect(confirm.getAttribute("aria-invalid")).toBe("true");
  type(confirm, "Example-Guest43");
  expect(screen.getByRole("status").textContent).toContain("don’t match");
  type(confirm, "Example-Guest42");
  expect(confirm.hasAttribute("aria-invalid")).toBe(false);
  expect(screen.getByRole("status").textContent).toBe("Passwords match");
  type(password, "Aa1!" + "é".repeat(37));
  expect(screen.getByText("Too long")).toBeTruthy();
  expect(screen.queryByText("Requirements met")).toBeNull();
  expect(password.checkValidity()).toBe(false);
  expect(screen.getByRole("status").textContent).toContain("don’t match");
  type(confirm, password.value);
  expect(screen.getByRole("status").textContent).not.toBe("Passwords match");
  type(confirm, "");
  expect(screen.getByRole("status").textContent).toBe("");
});
