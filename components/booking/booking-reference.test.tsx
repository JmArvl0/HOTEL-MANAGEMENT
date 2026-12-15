// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BookingReference } from "./booking-reference";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("copies only the displayed booking reference and acknowledges success", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<BookingReference value="HAVEN-1234" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy booking reference" }));
  expect(await screen.findByText("Copied")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith("HAVEN-1234");
});

it("keeps the reference readable when clipboard access is denied", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
  render(<BookingReference value="HAVEN-1234" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy booking reference" }));
  expect((await screen.findByRole("status")).textContent).toContain("manually");
  expect(screen.getByText("HAVEN-1234")).toBeTruthy();
  expect(screen.queryByText("Copied")).toBeNull();
});
