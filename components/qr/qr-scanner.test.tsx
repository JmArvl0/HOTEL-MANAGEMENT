// @vitest-environment jsdom
import { StrictMode } from "react";
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { QrScannerModal } from "./qr-scanner";

// jsdom has no matchMedia; Modal reads it on every render for reduced motion.
beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({ matches: false, media: query, onchange: null,
         addListener: () => {}, removeListener: () => {},
         addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as MediaQueryList;
  }
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockGetUserMedia() {
  const getUserMedia = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  return getUserMedia;
}

function renderModal(onClose = vi.fn()) {
  const view = render(<QrScannerModal onClose={onClose} onCta={vi.fn()} />);
  return { onClose, ...view };
}

describe("QrScannerModal", () => {
  it("renders a dialog with an accessible name from the title", () => {
    renderModal();
    expect(screen.getByRole("dialog", { name: "Scan a HAVEN QR code" })).toBeTruthy();
  });

  it("closes on Escape through the shared modal's key handler", () => {
    const onClose = renderModal().onClose;
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps Check code disabled until a token is typed, then submits it trimmed", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ result: "authorized", message: "Verified." }) });
    vi.stubGlobal("fetch", fetchMock);
    mockGetUserMedia();
    renderModal();

    const check = screen.getByRole("button", { name: /Check code/ }) as HTMLButtonElement;
    expect(check.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("QR / Check-in code"), { target: { value: "  ABC-123  " } });
    expect(check.disabled).toBe(false);
    await act(async () => { fireEvent.click(check); });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/qr/resolve",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ token: "ABC-123" }) })
    ));
  });

  it("shows a blocked-camera state with Try again and keeps manual entry available", async () => {
    const getUserMedia = mockGetUserMedia();
    getUserMedia.mockRejectedValue(new DOMException("Permission denied", "NotAllowedError"));
    renderModal();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start camera/ })); });

    await waitFor(() => expect(screen.getByText(/Camera access is blocked/)).toBeTruthy());
    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
    expect(screen.getByLabelText("QR / Check-in code")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Read a QR image" })).toBeTruthy();
  });

  it("stops the camera stream tracks on unmount", async () => {
    const getUserMedia = mockGetUserMedia();
    const track = { stop: vi.fn() };
    getUserMedia.mockResolvedValue({ getTracks: () => [track] });
    // jsdom has no rAF/2D-canvas pipeline — the tick loop can't run there.
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});

    const { unmount } = renderModal();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start camera/ })); });
    unmount();

    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it("accepts a printed room link once and hands the assigned guest the request action without staff details", async () => {
    const token = "a".repeat(43);
    const getUserMedia = mockGetUserMedia();
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      result: "authorized", resourceType: "room", action: "guest_request",
      room: { number: "406" }, reservationId: "stay-a"
    }));
    vi.stubGlobal("fetch", fetchMock);
    const onCta = vi.fn();
    render(<StrictMode><QrScannerModal standalone onCta={onCta} initialToken={"https://hotel.example/scan#room=" + token} /></StrictMode>);
    const request = await screen.findByRole("button", { name: "Request service" });
    expect(screen.getByRole("heading", { name: "Room 406" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: /placard/i })).toBeNull();
    expect(screen.queryByText("Current guest")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/qr/resolve", expect.objectContaining({ body: JSON.stringify({ token }) }));
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(onCta).not.toHaveBeenCalled();
    fireEvent.click(request);
    expect(onCta).toHaveBeenCalledWith("guest_request", "stay-a", "406");
  });

  it.each([
    ["confirmed", "Review check-in", "review_arrival"],
    ["checked_in", "Open reservation", "check_in"],
  ])("offers the correct Front Desk action for a %s stay without checking in on scan", async (status, label, action) => {
    const onCta = vi.fn();
    const fetch = vi.fn().mockResolvedValue(Response.json({
      result: "authorized", action: "check_in", resourceType: "reservation",
      reservation: { id: "stay-b", status, guestName: "Ada Flores", roomType: "Double",
        checkIn: "2026-12-15", checkOut: "2026-12-16" },
    }));
    vi.stubGlobal("fetch", fetch);
    render(<QrScannerModal canReviewArrival onClose={vi.fn()} onCta={onCta} initialToken="stay-code" />);
    const next = await screen.findByRole("button", { name: label });
    expect(onCta).not.toHaveBeenCalled();
    fireEvent.click(next);
    expect(onCta).toHaveBeenCalledWith(action, "stay-b", undefined);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("/api/qr/resolve");
  });

  it("shows the current guest and room from a staff scan and waits for staff to open the booking", async () => {
    const onCta = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      result: "authorized", action: "check_in", resourceType: "reservation",
      reservation: { id: "stay-b", guestName: "Ada Flores", roomNumber: "503", confirmationNumber: "EX-217",
        status: "confirmed", checkIn: "2026-12-15", checkOut: "2026-12-16", roomType: "Double" }
    })));
    render(<QrScannerModal onClose={vi.fn()} onCta={onCta} initialToken="stay-code" />);
    expect(await screen.findByRole("heading", { name: "Ada Flores" })).toBeTruthy();
    expect(screen.getByText("503")).toBeTruthy();
    expect(screen.getByText("EX-217")).toBeTruthy();
    expect(onCta).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open reservation" }));
    expect(onCta).toHaveBeenCalledWith("check_in", "stay-b", undefined);
  });

  it("keeps standalone booking results read-only for management", async () => {
    const onCta = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      result: "authorized", action: "check_in", resourceType: "reservation",
      reservation: { id: "stay-b", guestName: "Ada Flores", status: "confirmed",
        checkIn: "2026-12-15", checkOut: "2026-12-16", roomType: "Double" }
    })));
    render(<QrScannerModal standalone onCta={onCta} initialToken="stay-code" />);
    expect(await screen.findByRole("heading", { name: "Ada Flores", level: 2 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open reservation" })).toBeNull();
    expect(screen.getByText("Not assigned")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onCta).toHaveBeenCalledWith("check_in", undefined, undefined);
  });

  it("limits the guest's Express Pass result to their own reservation", async () => {
    const onCta = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      result: "authorized", action: "reservation", resourceType: "reservation",
      reservation: { id: "stay-c", status: "confirmed", checkIn: "2026-12-14", checkOut: "2026-12-16", roomType: "Double" }
    })));
    render(<QrScannerModal standalone onCta={onCta} initialToken="guest-pass" />);
    fireEvent.click(await screen.findByRole("button", { name: "View my reservation" }));
    expect(onCta).toHaveBeenCalledWith("reservation", "stay-c", undefined);
    expect(screen.queryByText("stay-c")).toBeNull();
    expect(screen.queryByText(/Check ID/)).toBeNull();
  });

  it("clears the last result before a new scan, including failed scans", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ result: "authorized", resourceType: "room",
        action: "room_summary", room: { id: "room-a", number: "509" },
        currentStay: { guestName: "Ben Kay", checkIn: "2026-12-14", checkOut: "2026-12-16" } }))
      .mockResolvedValueOnce(Response.json({ result: "revoked" }, { status: 410 })));
    render(<QrScannerModal standalone onCta={vi.fn()} initialToken="first-code" />);
    expect(await screen.findByText("Ben Kay")).toBeTruthy();
    expect(screen.getByRole("link", { name: /View placard/ }).getAttribute("href")).toBe("/qr-placard/room-a");
    fireEvent.click(screen.getByRole("button", { name: "Scan another code" }));
    fireEvent.change(screen.getByLabelText("QR / Check-in code"), { target: { value: "second-code" } });
    fireEvent.click(screen.getByRole("button", { name: "Check code" }));
    expect(await screen.findByRole("heading", { name: "Code replaced" })).toBeTruthy();
    expect(screen.queryByText("Ben Kay")).toBeNull();
    expect(screen.queryByRole("link", { name: /View placard/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try another code" }));
    expect(screen.getByRole("button", { name: "Start camera" })).toBeTruthy();
  });

  it("routes maintenance to work orders and shows the next service date", async () => {
    const onCta = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      result: "authorized", resourceType: "room", action: "work_orders", room: { id: "rm-3", number: "310" },
      openOrders: 1, dueAssets: [{ id: "a-1", name: "Air conditioner", nextServiceDate: "2026-12-15" }]
    })));
    render(<QrScannerModal onClose={vi.fn()} onCta={onCta} initialToken="room-code" />);
    expect(await screen.findByText("Air conditioner")).toBeTruthy();
    expect(screen.getByText(/^Due /)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Room 310 orders" }));
    expect(onCta).toHaveBeenCalledWith("work_orders", undefined, "310");
  });

  it("deep-links a room scan into that room's queue with its actionable ids", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        result: "authorized", resourceType: "room", action: "room_tasks",
        room: { id: "RM-1", number: "305", floor: 3, status: "dirty", housekeeping: "dirty" },
        openTasks: 2, tasks: [{ id: "HKT-1", status: "pending" }, { id: "HKT-2", status: "in_progress" }],
        message: "Room 305 opened."
      })
    });
    vi.stubGlobal("fetch", fetchMock);
    mockGetUserMedia();
    const onCta = vi.fn();
    render(<QrScannerModal onClose={vi.fn()} onCta={onCta} />);

    fireEvent.change(screen.getByLabelText("QR / Check-in code"), { target: { value: "ROOMTOKEN" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Check code/ })); });

    await waitFor(() => expect(screen.getByRole("button", { name: "Open Room 305 tasks" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Open Room 305 tasks" }));
    expect(onCta).toHaveBeenCalledWith("room_tasks", undefined, "305");
  });
});
