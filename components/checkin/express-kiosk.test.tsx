// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExpressKiosk } from "./express-kiosk";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps manual verification available without a camera and preserves the sign-in destination", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: "Sign in first." }) });
  vi.stubGlobal("fetch", fetch);
  render(<ExpressKiosk />);
  expect(await screen.findByText(/No camera detected/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Enter check-in code"), { target: { value: " example " } });
  fireEvent.click(screen.getByRole("button", { name: "Check in" }));
  const signIn = await screen.findByRole("link", { name: "Sign in to Haven" });
  expect(signIn.getAttribute("href")).toBe("/login?callbackUrl=%2Fcheckin%2Fkiosk");
  expect(fetch).toHaveBeenCalledWith("/api/qr/express-checkin", expect.objectContaining({ method: "POST", body: JSON.stringify({ qrToken: "example" }) }));
  expect(screen.queryByText("Digital key")).toBeNull();
});

it("exposes the room only on success and clears the previous guest’s code on reset", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: true, json: async () => ({ data: { roomNumber: "501", roomFloor: "5", digitalKey: "Sample" } }),
  }));
  render(<ExpressKiosk />);
  fireEvent.change(screen.getByLabelText("Enter check-in code"), { target: { value: "example" } });
  fireEvent.click(screen.getByRole("button", { name: "Check in" }));
  expect(await screen.findByText("501")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Check in another stay" }));
  expect(screen.queryByText("Sample")).toBeNull();
  expect((screen.getByLabelText("Enter check-in code") as HTMLInputElement).value).toBe("");
});
