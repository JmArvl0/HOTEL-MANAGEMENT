// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";

vi.mock("@/lib/report-client-error", () => ({ reportClientError: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("speaks to staff and guests alike, with a dark label on a light button", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const retry = vi.fn();
  render(<ErrorPage error={new Error("x")} retry={retry} />);
  expect(document.body.textContent).not.toMatch(/reservation/i);
  const button = screen.getByRole("button", { name: "Try again" });
  expect([button.style.background, button.style.color]).toEqual(["rgb(232, 237, 244)", "rgb(17, 24, 39)"]);
  fireEvent.click(button);
  expect(retry).toHaveBeenCalledOnce();
});
