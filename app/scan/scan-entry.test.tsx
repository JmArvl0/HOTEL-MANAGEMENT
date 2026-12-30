// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { generateQrToken } from "@/lib/qr/tokens";
import { ScanEntry } from "./scan-entry";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/supabase", () => ({ supabase: null }));

afterEach(() => {
  cleanup();
  push.mockClear();
  window.history.replaceState(null, "", "/");
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it("opens a native placard exactly once and uses the stay returned by Haven", async () => {
  const token = generateQrToken();
  const fetch = vi.fn(async () => Response.json({
    result: "authorized", action: "guest_request", resourceType: "room", room: { number: "406" }, reservationId: "stay-a",
  }));
  vi.stubGlobal("fetch", fetch);
  window.history.replaceState(null, "", "/scan#room=" + token);
  render(<StrictMode><ScanEntry role="guest" /></StrictMode>);
  const request = await screen.findByRole("button", { name: "Request service" });
  expect(location.hash).toBe("");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith("/api/qr/resolve", expect.objectContaining({ body: JSON.stringify({ token }) }));
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(request);
  expect(push).toHaveBeenCalledWith("/account/requests?reservation=stay-a&arrange=1");
});

it("requires sign-in, resumes one room in the same tab and withholds room details on refusal", async () => {
  const token = generateQrToken();
  const fetch = vi.fn(async () => Response.json({ result: "unauthorized", message: "Check your assigned room." }, { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  window.history.replaceState(null, "", "/scan#room=" + token);
  const signedOut = render(<ScanEntry role={null} />);
  const link = await screen.findByRole("link", { name: "Sign in" });
  expect(link.getAttribute("href")).toBe("/login?callbackUrl=%2Fscan");
  expect(fetch).not.toHaveBeenCalled();
  link.addEventListener("click", e => e.preventDefault());
  fireEvent.click(link);
  signedOut.unmount();
  const signedIn = render(<StrictMode><ScanEntry role="guest" /></StrictMode>);
  await screen.findByText("Access restricted");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Request service")).toBeNull();
  signedIn.unmount();
  render(<ScanEntry role="guest" />);
  await waitFor(() => expect(screen.getByText("Start camera")).toBeTruthy());
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("ignores a malformed link instead of submitting or opening its target", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  window.history.replaceState(null, "", "/scan#room=https://example.invalid/");
  render(<ScanEntry role="guest" />);
  await screen.findByText("Start camera");
  expect(fetch).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
});
