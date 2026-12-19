// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NewPasswordFields } from "./guest-password-fields";
import { ProfileForm } from "./account-forms";

vi.mock("next-auth/react", () => ({ useSession: () => ({ update: vi.fn() }) }));
afterEach(cleanup);

it("uses the sign-up phone picker without making a profile number mandatory", () => {
  const { container } = render(<ProfileForm defaults={{name: "Example Guest", email: "guest@example.invalid", address: "", nationality: "", mobile: "+639170000000"}} />);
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
  expect(screen.getByRole("status").textContent).toContain("don’t match");
  type(confirm, "Example-Guest42");
  expect(screen.getByRole("status").textContent).toBe("Passwords match");
  type(password, "Aa1!" + "é".repeat(37));
  expect(screen.getByText("Too long")).toBeTruthy();
  expect(screen.queryByText("Requirements met")).toBeNull();
  expect(password.checkValidity()).toBe(false);
  expect(screen.getByRole("status").textContent).toContain("don’t match");
});
