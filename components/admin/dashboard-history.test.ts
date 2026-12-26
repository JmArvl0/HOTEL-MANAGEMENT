// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { signOut } from "next-auth/react";
import { guardDashboardHistory, signOutAdmin } from "./dashboard-history";

vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  document.documentElement.style.removeProperty("display");
});

it("replaces the admin page only after sign-out succeeds", async () => {
  const replace = vi.fn();
  vi.stubGlobal("window", { location: { replace } });
  vi.mocked(signOut).mockRejectedValueOnce(new Error("offline"));
  await expect(signOutAdmin()).rejects.toThrow("offline");
  expect(replace).not.toHaveBeenCalled();
  await signOutAdmin();
  expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/", redirect: false });
  expect(replace).toHaveBeenCalledExactlyOnceWith("/");
});

it("keeps a cached dashboard hidden until a fresh server navigation rechecks the session", () => {
  const reload = vi.fn();
  const browser = Object.assign(new EventTarget(), { location: { reload } });
  vi.stubGlobal("window", browser);
  const dispose = guardDashboardHistory();
  browser.dispatchEvent(new PageTransitionEvent("pageshow"));
  browser.dispatchEvent(new PageTransitionEvent("pagehide"));
  expect(reload).not.toHaveBeenCalled();
  expect(document.documentElement.style.display).toBe("");
  browser.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  expect(document.documentElement.style.display).toBe("none");
  browser.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  expect(reload).toHaveBeenCalledTimes(1);
  expect(document.documentElement.style.display).toBe("none");
  dispose();
  browser.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  expect(reload).toHaveBeenCalledTimes(1);
});
