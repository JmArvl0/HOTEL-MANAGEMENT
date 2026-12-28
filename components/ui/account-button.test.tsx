// @vitest-environment jsdom
import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountButton } from "./account-button";
import { ProfilePopover } from "./ProfilePopover";

afterEach(cleanup);
const show = (name?: string | null) => {
  const ref = createRef<HTMLButtonElement>();
  render(<><AccountButton ref={ref} name={name} email="manager2@haven.test" open onToggle={vi.fn()} /><ProfilePopover variant="staff" user={{ name, email: "manager2@haven.test" }} roleLabel="manager" triggerRef={ref} open onClose={vi.fn()} onSignOut={vi.fn()} /></>);
  return screen.getByRole("button", { name: /^Account menu/ });
};

it("shows the first name, and keeps the full name in its label and in the menu", () => {
  const button = show("  Live Check  Manager ");
  expect(button.querySelector(":scope > span")!.textContent).toBe("Live");
  expect(button.getAttribute("aria-label")).toBe("Account menu, Live Check  Manager");
  expect(document.querySelector(".profile-popover-name")!.textContent).toBe("Live Check  Manager");
});

it("uses a plain profile icon on the button and in the menu without a photo", () => {
  expect(show("Live Check Manager").querySelector("b .haven-profile-photo svg")).toBeTruthy();
  expect(document.querySelector(".profile-popover-avatar .haven-profile-photo svg")).toBeTruthy();
  expect(document.querySelector(".profile-popover-avatar img")).toBeNull();
});

it.each([undefined, null, "", "   "])("still works without a name (%j)", name => {
  const button = show(name);
  expect(button.getAttribute("aria-label")).toBe("Account menu");
  expect(button.querySelector(":scope > span")!.textContent).toBe("Account");
  expect(button.querySelector("b svg")).toBeTruthy();
});

it("does not use paragraphs, which the header would restyle", () => {
  show("Live Check Manager");
  expect(document.querySelector(".profile-popover-info p")).toBeNull();
});
