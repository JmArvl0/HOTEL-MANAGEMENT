// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExpiredStay, HeldStayHeader } from "./held-stay-header";
import { HeldStaySummary } from "./held-stay-summary";

vi.mock("./hold-countdown", () => ({ HoldCountdown: () => null }));
afterEach(cleanup);

it("keeps the held room and amount on the mobile disclosure with one shared summary", () => {
  render(<><HeldStayHeader title="Review your rooms" expiresAt="2027-01-01T00:00:00Z" recoveryUrl="/" />
    <HeldStaySummary title="2 × Garden Twin" deposit={2600}><div>Two rooms</div></HeldStaySummary></>);
  expect(screen.getByRole("heading", { name: "Review your rooms" })).toBeTruthy();
  const toggle = screen.getByRole("button", { name: /2 × Garden Twin.*Today.*2,600/ });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(document.getElementById(toggle.getAttribute("aria-controls")!)?.textContent).toBe("Two rooms");
});
it("returns an expired stay to its original search", () => {
  render(<ExpiredStay recoveryUrl="/booking/search?guests=4" />);
  expect(screen.getByRole("link", { name: "Check availability" }).getAttribute("href")).toBe("/booking/search?guests=4");
});
