// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PaymentSettingsPanel from "./payment-settings-panel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const current = { depositMethod: "xendit", version: 5, xenditConfigured: true, lastUpdated: null as string | null, lastUpdatedBy: null as string | null, trail: [] as unknown[] };
let state = current, reply = { status: 200, error: "" };
const notify = vi.fn();
beforeEach(() => {
  state = current; reply = { status: 200, error: "" }; notify.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== "PATCH") return Response.json({ data: state });
    if (reply.status !== 200) return Response.json({ error: reply.error }, { status: reply.status });
    state = { ...state, depositMethod: JSON.parse(String(init.body)).depositMethod, version: 6 };
    return Response.json({ data: {} });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const patches = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PATCH");
async function ask(button: string, reason: string) {
  fireEvent.click(await screen.findByRole("button", { name: button }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: reason } });
  fireEvent.click(dialog.getByRole("button", { name: button }));
  return dialog;
}

it("switches only after a reason, and then shows the new state", async () => {
  render(<PaymentSettingsPanel notify={notify} />);
  expect(await screen.findByText("Guests can pay online now")).toBeTruthy();
  const dialog = await ask("Turn off", "");
  expect(dialog.getByRole("alert").textContent).toContain("Write a short reason");
  expect(patches()).toHaveLength(0);
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Pause new checkouts" } });
  fireEvent.click(dialog.getByRole("button", { name: "Turn off" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Guests cannot pay online"));
  expect(patches()).toEqual([["/api/admin/deposit-method", expect.objectContaining({ body: JSON.stringify({ depositMethod: "off", reason: "Pause new checkouts", version: 5 }) })]]);
  expect(notify).toHaveBeenCalledWith(expect.stringContaining("Online payment is off"));
});

it("does not say guests can pay while Xendit is not set up", async () => {
  state = { ...current, xenditConfigured: false };
  render(<PaymentSettingsPanel notify={notify} />);
  expect(await screen.findByText("Guests cannot pay yet")).toBeTruthy();
  cleanup();
  state = { ...current, depositMethod: "off", xenditConfigured: false };
  render(<PaymentSettingsPanel notify={notify} />);
  expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Turn on" })).disabled).toBe(true);
});

it("explains a refused switch and stays open", async () => {
  reply = { status: 409, error: "The configuration changed since you opened it. Refresh and try again." };
  render(<PaymentSettingsPanel notify={notify} />);
  const dialog = await ask("Turn off", "Pause");
  expect((await dialog.findByRole("alert")).textContent).toContain("Someone else changed this setting");
  expect(notify).not.toHaveBeenCalled();
});

it("keeps guest previews separate from the live switch and opens the Owner history", async () => {
  state = { ...current, trail: [{ id: 1, action: "admin_update_deposit_method", created_at: "2026-12-22T03:40:00Z", actorName: "Owner", reason: "Checkout verified" }] };
  render(<PaymentSettingsPanel notify={notify} />);
  const preview = await screen.findByRole("region", { name: "Guest preview" });
  expect(within(preview).getByText("Online checkout unavailable")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "When on" }));
  expect(within(preview).getByText("Pay your deposit")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Room" }));
  expect(within(preview).getByText("Book Room 304")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Change history" }));
  expect(within(screen.getByRole("dialog")).getByText("Checkout verified")).toBeTruthy();
  expect(patches()).toHaveLength(0);
});

const snapshot = { status: "Active", configuredBy: "Admin", lastUpdated: null, depositMethod: "xendit", version: 6 } as const;
it("uses the Admin snapshot, keeps Owner history private and blocks an outdated confirmation", async () => {
  const view = (version: number) => <PaymentSettingsPanel role="admin" payments={{ ...snapshot, version }} gateway={{ xenditConfigured: true }} />;
  const { rerender } = render(view(6));
  expect(screen.queryByRole("button", { name: "Change history" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Setup details" }));
  expect(screen.getByText("/api/webhooks/xendit")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Prepare for maintenance" } });
  rerender(view(7));
  expect(dialog.getByRole("alert").textContent).toContain("Someone else changed this setting");
  expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Turn off" }).disabled).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps enabling disabled when an Admin has no gateway result", () => {
  render(<PaymentSettingsPanel role="admin" payments={{ ...snapshot, depositMethod: "off" }} gateway={undefined} />);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Turn on" }).disabled).toBe(true);
  expect(screen.getByText(/Xendit status is unavailable/)).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
});
