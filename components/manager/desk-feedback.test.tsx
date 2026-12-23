// @vitest-environment jsdom
// Every desk action must say it worked and refresh the Bookings list at once, not at the next 30 second read.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ select: (section: string) => { void section; }, version: -1, open: (id: string) => { void id; }, checkIn: (id: string) => { void id; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/components/ui/account-sidebar", async original => ({ ...await original<object>(), AccountSidebar: ({ onSelect }: { onSelect: typeof seen.select }) => { seen.select = onSelect; return null; } }));
vi.mock("@/components/ai/ai-drawer-entry", () => ({ default: () => null }));
vi.mock("@/components/front-desk/past-checkout-panel", () => ({ PastCheckoutPanel: () => null }));
vi.mock("@/components/front-desk/fused-room-rack-panel", () => ({ default: (props: { refreshVersion: number; onOpenReservation: typeof seen.open; onCheckIn: typeof seen.checkIn }) => {
  seen.version = props.refreshVersion; seen.open = props.onOpenReservation; seen.checkIn = props.onCheckIn; return null;
} }));
vi.mock("./front-desk-arrival-dialog", () => ({ default: ({ onCheckedIn }: { onCheckedIn: () => void }) => <button onClick={onCheckedIn}>Finish check-in</button> }));
vi.mock("./stay-time-dialog", () => ({ default: ({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) => <button onClick={() => { onClose(); onDone("Early check-in for 11:00 AM sent to the Manager."); }}>Send request</button> }));
vi.mock("./reservation-detail-modal", () => ({ ReservationDetailModal: ({ detail, closeReservation, stayTime }: { detail: { reservation: object }; closeReservation: (status: string) => void; stayTime: (item: object, kind: string) => void }) => <>
  <button onClick={() => closeReservation("cancelled")}>Cancel this one</button><button onClick={() => stayTime(detail.reservation, "early_check_in")}>Ask early</button></> }));

const { default: ManagerDashboardClient } = await import("./manager-dashboard-client");
const reservation = { id: "r1", guest_name: "Ana Reyes", confirmation_number: "HVN-261223-0A1B2C", room_number: "102", room_type: "Garden Twin", check_in: "2027-01-12", check_out: "2027-01-14", status: "confirmed" };
let group: object | null;
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(50); });
const click = async (name: string) => { fireEvent.click(screen.getByRole("button", { name })); await settle(); };

beforeEach(async () => {
  vi.useFakeTimers(); group = null;
  Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), scrollTo() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json({ data: String(url).includes("/api/staff/reservations/") ? { reservation, group } : null })));
  render(<ManagerDashboardClient user={{ id: "u1", name: "Test Person", role: "front_desk" }} />);
  await settle(); await act(async () => { seen.select("reservations"); }); await settle();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const refreshed = async (work: () => Promise<void>, message: RegExp) => {
  const before = seen.version;
  await work();
  expect(screen.getByText(message)).toBeTruthy();
  expect(seen.version).toBeGreaterThan(before);
};

it("confirms a check-in and refreshes Bookings", () => refreshed(async () => {
  await act(async () => { seen.checkIn("r1"); }); await settle(); await click("Finish check-in");
}, /Guest checked in/));

it("confirms an early check-in request, above the booking that opens again", () => refreshed(async () => {
  await act(async () => { seen.open("r1"); }); await settle(); await click("Ask early"); await click("Send request");
}, /sent to the Manager/));

it("names the booking and room before cancelling one room of a group, then confirms", () => refreshed(async () => {
  group = { id: "g1", reference: "GRP-1", rooms: [] };
  await act(async () => { seen.open("r1"); }); await settle(); await click("Cancel this one");
  const dialog = screen.getByRole("dialog");
  expect(dialog.textContent).toMatch(/Ana Reyes · HVN-261223-0A1B2C · Room 102, Garden Twin/);
  expect(screen.getByRole("button", { name: "Keep reservation" })).toBeTruthy();
  const reason = within(dialog).getByRole("combobox") as HTMLSelectElement;
  fireEvent.change(reason, { target: { value: [...reason.options].find(option => option.value && option.value !== "other")!.value } });
  await click("Cancel this room");
}, /Room cancelled/));
