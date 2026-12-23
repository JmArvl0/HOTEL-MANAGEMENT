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
