// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import { hasUnsavedChanges } from "@/components/ui/unsaved-changes";
import AdminDashboardClient from "./admin-dashboard-client";

vi.mock("@/components/ai/ask-bar", () => ({ default: () => null }));
vi.mock("@/components/auth/session-expiry-guard", () => ({ SessionExpiryGuard: () => null }));
vi.mock("./admin-overview", () => ({ default: () => <p>Admin overview</p> }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
window.matchMedia ??= ((media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("asks before a page change would throw away unsaved website edits", async () => {
  const saved = { draft: DEFAULT_WEBSITE_CONTENT, published: DEFAULT_WEBSITE_CONTENT, version: 1, published_version: 1, images: [], published_at: null };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.startsWith("/api/admin/website") ? { data: saved, location: null } : { data: {} })));
  render(<AdminDashboardClient user={{ id: "a", name: "Ada", email: "a@example.test", role: "admin" }} />);
  const go = (name: string) => {
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const palette = screen.getByRole("dialog");
    fireEvent.change(within(palette).getByRole("combobox", { name: "Search workspace" }), { target: { value: name } });
    fireEvent.click(within(palette).getAllByRole("option")[0]);
    fireEvent.click(within(palette).getByRole("button", { name: "Open page" }));
  };
  go("Website Content");
  const headline = () => screen.findByRole("textbox", { name: "Hero headline" }) as Promise<HTMLInputElement>;
  fireEvent.change(await headline(), { target: { value: "Not saved yet" } });
  expect(hasUnsavedChanges()).toBe(true);

  go("Dashboard");
  await screen.findByRole("button", { name: "Keep editing" });
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  expect(screen.queryByRole("combobox", { name: "Search workspace" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Keep editing" }));
  expect((await headline()).value).toBe("Not saved yet");

  go("Dashboard");
  fireEvent.click(await screen.findByRole("button", { name: "Leave page" }));
  await screen.findByText("Admin overview");
  await waitFor(() => expect(hasUnsavedChanges()).toBe(false));

  // Nothing unsaved: the page opens at once, with no question.
  go("Website Content");
  await headline();
  go("Dashboard");
  expect(await screen.findByText("Admin overview")).toBeTruthy();
  expect(screen.queryByText("Leave without saving?")).toBeNull();
});
