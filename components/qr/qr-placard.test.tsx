// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QrPlacard } from "./qr-placard";

const room = { id: "rm-9", number: "407", floor: 4, type: "Double" };
const original = "data:image/png;base64,AAAA";
const replacement = "data:image/png;base64,BBBB";
const print = () => screen.getByRole<HTMLButtonElement>("button", { name: "Print or save as PDF" });
const image = () => screen.getByRole("img", { name: "Room 407 QR code" });

beforeEach(() => {
  vi.stubGlobal("print", vi.fn());
  vi.stubGlobal("matchMedia", () => ({
    matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn()
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function ready(canRotate = true) {
  render(<QrPlacard room={room} dataUrl={original} canRotate={canRotate} />);
  expect(print().disabled).toBe(true);
  fireEvent.load(image());
  await screen.findByText("Active room QR");
}

function confirmReplacement() {
  fireEvent.click(screen.getByRole("button", { name: "Replace QR code" }));
  fireEvent.click(screen.getByRole("button", { name: "Replace QR" }));
}

describe("Room QR placard", () => {
  it("enables printing only after loading, with no replacement action for staff without that right", async () => {
    await ready(false);
    expect(screen.queryByRole("button", { name: "Replace QR code" })).toBeNull();
    expect(image().getAttribute("src")).toBe(original);
    expect(screen.getByRole("main").dataset.printable).toBe("true");
    fireEvent.click(print());
    expect(window.print).toHaveBeenCalledOnce();
  });

  it("keeps the QR in place when replacement is cancelled", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Replace QR code" }));
    expect(screen.getByText(/printed placard will stop working/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(image().getAttribute("src")).toBe(original);
    expect(print().disabled).toBe(false);
  });

  it("requires confirmation and a freshly loaded code before reprinting", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: { dataUrl: replacement } }));
    vi.stubGlobal("fetch", fetchMock);
    await ready();
    confirmReplacement();
    await waitFor(() => expect(image().getAttribute("src")).toBe(replacement));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/qr/room/rm-9/rotate", expect.objectContaining({ method: "POST" }));
    expect(print().disabled).toBe(true);
    fireEvent.load(image());
    expect(await screen.findByText("New QR active")).toBeTruthy();
    expect(print().disabled).toBe(false);
    expect(screen.getByText(/Print and post this placard in Room 407/)).toBeTruthy();
  });

  it("never prints a possibly revoked placard after a lost response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Network error")));
    await ready();
    confirmReplacement();
    expect(await screen.findByRole("button", { name: "Reload placard" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Print or save as PDF" })).toBeNull();
    expect(screen.queryByRole("img", { name: "Room 407 QR code" })).toBeNull();
    expect(screen.getByRole("main").dataset.printable).toBe("false");
  });
});
