// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HeldStayHeader } from "./held-stay-header";

vi.mock("./hold-countdown", () => ({ HoldCountdown: () => null }));
afterEach(cleanup);

it("keeps the rooms and the link text apart", () => {
  render(<HeldStayHeader title="Review your rooms" expiresAt="2027-01-01T00:00:00Z" recoveryUrl="/" roomType="2 × Garden Twin" />);
  expect(screen.getByRole("link").textContent?.trim()).toBe("2 × Garden Twin View stay");
});
