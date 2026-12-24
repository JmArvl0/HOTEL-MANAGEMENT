// @vitest-environment jsdom
// Front Desk lists stop refreshing in a hidden tab, refresh once on return and keep their old pace while visible.
import { act, cleanup, render, renderHook } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FrontDeskTodayPanel from "./front-desk-today-panel";
import { PastCheckoutPanel } from "./past-checkout-panel";
import FrontOfficeRack from "./fused-room-rack-panel";
import GuestManagementWorkspace from "@/components/manager/guest-management-workspace";
import GuestRequestsPanel from "@/components/manager/guest-requests-panel";
import HandoverPanel from "@/components/manager/handover-panel";
import { OperatingDateBanner } from "@/components/manager/hotel-operations-panel";
import TransportationPanel from "@/components/manager/transportation-panel";
import WorkforcePanel from "@/components/manager/workforce-panel";
import { useFrontOfficeRack } from "@/hooks/use-front-office-rack";

let hidden = false;
const request = vi.fn();
const reply = (url: string) => {
  if (url.includes("/bookings")) return { rows: [], total: 0, page: 1, counts: {}, daily: [] };
  if (url.includes("/rack")) return { from: "2026-12-24", days: 7, rooms: [], reservations: [] };
  if (url.includes("/today")) return { today: "2026-12-24", now: "10:00", money: true, arrivals: [], departures: [], transfers: [], roomTypes: [] };
  if (url.includes("/stay-time")) return { overstays: [], fees: [] };
  if (url.includes("/staff/guests")) return { rows: [], flagsAvailable: true, today: "2026-12-24" };
  if (url.includes("request-stock")) return { inventory: [], requestable: [] };
  if (url.includes("/references")) return { rooms: [], reservations: [], tasks: [], guests: [] };
  if (url.includes("/handover?")) return { items: [] };
  if (url.includes("/operational-date")) return { active: true, lagging: false };
  return [];
};
const calls = (path: string) => request.mock.calls.filter(([url]) => String(url).startsWith(path)).length;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = async (visible: boolean) => {
  hidden = !visible;
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
};
const focus = () => act(async () => { window.dispatchEvent(new Event("focus")); });

beforeEach(() => {
  hidden = false;
  vi.useFakeTimers();
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  request.mockReset().mockImplementation(async (url: string) => Response.json({ data: reply(url) }));
  vi.stubGlobal("fetch", request);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const noop = () => {};
const bookings = <FrontOfficeRack role="front_desk" workspace="reservations" onOpenFolio={noop} onCheckIn={noop} />;
const lists: [string, string, number, ReactElement][] = [
  ["bookings", "/api/staff/bookings", 30_000, bookings],
  ["room rack", "/api/rack", 30_000, bookings],
  ["today", "/api/front-desk/today", 120_000, <FrontDeskTodayPanel key="today" actions={{ onOpenReservation: noop, onAssignRoom: noop }} />],
  ["past checkout", "/api/stay-time", 60_000, <PastCheckoutPanel key="past" role="front_desk" />],
  ["guests", "/api/staff/guests", 30_000, <GuestManagementWorkspace key="guests" role="front_desk" search="" setSearch={noop} onViewReservation={noop} />],
  ["guest requests", "/api/resources/guest_requests", 30_000, <GuestRequestsPanel key="requests" role="front_desk" />],
  ["transportation", "/api/transportation", 30_000, <TransportationPanel key="rides" role="front_desk" />],
  ["operating day", "/api/staff/operational-date", 30_000, <OperatingDateBanner key="day" />],
  ["handover", "/api/staff/handover?archived=false", 30_000, <HandoverPanel key="handover" role="front_desk" />],
  ["staff availability", "/api/staff/workforce", 30_000, <WorkforcePanel key="workforce" />],
];

describe("Front Desk lists in a hidden tab", () => {
  it.each(lists)("%s: pauses while hidden and refreshes once on return", async (_name, path, every, screen) => {
    const view = render(screen);
    await wait(1_000);
    expect(calls(path)).toBe(1);
    await wait(every - 2_000);
    expect(calls(path)).toBe(1);
    await wait(2_000);
    await wait(200); // the booking calendar waits 180 ms before it asks
    expect(calls(path)).toBe(2);
    await show(false);
    await wait(every * 3);
    expect(calls(path)).toBe(2);
    await show(true);
    await focus();
    await wait(500);
    expect(calls(path)).toBe(3);
    view.unmount();
    await show(true);
    await wait(every * 2);
    expect(calls(path)).toBe(3);
  });

  it("does not poll the operating day again after an error", async () => {
    request.mockImplementation(async () => Response.json({ error: "Unavailable" }, { status: 500 }));
    render(<OperatingDateBanner />);
    await wait(1_000);
    await wait(90_000);
    await show(true);
    expect(calls("/api/staff/operational-date")).toBe(1);
  });

  it("refreshes rides when their details change", async () => {
    render(<TransportationPanel role="front_desk" />);
    await wait(1_000);
    await act(async () => { window.dispatchEvent(new Event("haven-ride-details-updated")); });
    expect(calls("/api/transportation")).toBe(2);
  });

  it("cancels a running rack refresh when the window changes or the page closes, and keeps the last rack on failure", async () => {
    const { result, unmount } = renderHook(() => useFrontOfficeRack());
    await wait(0);
    const saved = result.current.snapshot;
    expect(saved).toBeTruthy();
    request.mockRejectedValueOnce(new Error("offline"));
    await show(true);
    expect(result.current.snapshot).toBe(saved);
    expect(result.current.error).not.toBe("");

    const signals: AbortSignal[] = [];
    request.mockImplementation((_url: string, init: RequestInit) => { signals.push(init.signal!); return new Promise(() => {}); });
    await show(true);
    await show(true);
    expect(signals.map(signal => signal.aborted)).toEqual([true, false]);
    await act(async () => result.current.shift(1));
    expect(signals.map(signal => signal.aborted)).toEqual([true, true, false]);
    await show(true);
    unmount();
    expect(signals.every(signal => signal.aborted)).toBe(true);
  });
});
