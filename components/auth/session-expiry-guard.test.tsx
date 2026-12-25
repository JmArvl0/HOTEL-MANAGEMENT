/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { formatSessionCountdown, SessionExpiryGuard } from "@/components/auth/session-expiry-guard";

const signOut = vi.fn();
vi.mock("next-auth/react", () => ({ signOut: (...args: unknown[]) => signOut(...args) }));

afterEach(() => {
  cleanup();
  signOut.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SessionExpiryGuard", () => {
  const answer = (status: number, body: unknown) => vi.fn(async (url: string, init?: RequestInit) =>
    init?.method === "POST" ? Response.json(body, { status }) : Response.json({ data: {} }));
  const soon = (ms: number) => new Date(Date.now() + ms).toISOString();

  it("stays out of the way until the last five minutes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-21T04:00:00.000Z"));
    const { container } = render(<SessionExpiryGuard expiresAt="2026-09-21T04:06:00.000Z" />);
    expect(container.textContent).toBe("");
    act(() => vi.advanceTimersByTime(60_000));
    expect(container.textContent).toContain("You will be signed out in 5:00");
    expect(screen.getByRole("status").textContent).toBe("You will be signed out in 5 minutes.");
    expect([formatSessionCountdown(65_000), formatSessionCountdown(9_000), formatSessionCountdown(-1)]).toEqual(["1:05", "0:09", "0:00"]);
  });

  it("keeps the person signed in with one tap", async () => {
    vi.stubGlobal("fetch", answer(200, { data: { expiresAt: soon(1_800_000) } }));
    render(<SessionExpiryGuard expiresAt={soon(120_000)} />);
    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
    await waitFor(() => expect(screen.queryByText(/You will be signed out/)).toBeNull());
  });

  it("says when it did not work, and lets the person try again", async () => {
    vi.stubGlobal("fetch", answer(503, { error: "down" }));
    render(<SessionExpiryGuard expiresAt={soon(120_000)} />);
    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
    expect((screen.getByRole("button", { name: "Stay signed in" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("does not promise more time when the sign-in reached its limit", async () => {
    vi.stubGlobal("fetch", answer(200, { data: { expiresAt: soon(120_000) } }));
    render(<SessionExpiryGuard expiresAt={soon(120_000)} />);
    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Save your work");
    expect(screen.queryByRole("button", { name: "Stay signed in" })).toBeNull();
  });

  it("hides the guest timer but still blocks access on expiry", () => {
    vi.useFakeTimers();
    const { container } = render(<SessionExpiryGuard showWarning={false} expiresAt={new Date(Date.now() + 240000).toISOString()} />);
    expect(container.querySelector(".session-warning")).toBeNull();
    act(() => vi.advanceTimersByTime(240000));
    expect(screen.getByText("Welcome back")).toBeTruthy();
    expect(container.querySelector(".session-warning")).toBeNull();
  });

  it("blocks the application after expiry and offers only sign-in recovery", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-21T04:00:01.000Z"));
    window.history.replaceState(null, "", "/manager_dashboard?section=folios");
    render(<SessionExpiryGuard expiresAt="2026-09-21T04:00:00.000Z" />);

    expect(screen.getByRole("alertdialog", { name: "Welcome back" })).toBeTruthy();
    const signInAgain = screen.getByRole("button", { name: "Sign in again" });
    expect(document.activeElement).toBe(signInAgain);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(signInAgain);
    fireEvent.click(signInAgain);
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/login?callbackUrl=%2Fmanager_dashboard%3Fsection%3Dfolios" });
  });

  it("never warns or blocks while the cookie policy is off", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { cookieEnabled: false } })));
    const { container } = render(<SessionExpiryGuard expiresAt={soon(-1000)} />);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(container.textContent).toBe("");
  });

  it("keeps counting when the policy flag cannot be read (fail open)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    render(<SessionExpiryGuard expiresAt={soon(120_000)} />);
    await act(async () => {});
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
