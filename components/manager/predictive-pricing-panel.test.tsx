// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PredictivePricingPanel, { PastPriceChanges } from "./predictive-pricing-panel";

class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;

const recommendation = {
  roomTypeId: "garden", roomTypeName: "Garden Twin", targetDate: "2026-09-18",
  baseRate: 5800, sellingRate: 5800, reviewKey: "a".repeat(64), observations: 12, projectedOccupancy: 85, recommendedRate: 6960,
  percentageChange: 20, demandTier: "high", reasoning: "+20% surge due to 85% projected Friday occupancy.",
  bookingPace: 2, confidence: "medium", occupancyBasis: "prediction", occupancyScope: "room_type", floorRate: 4640,
  ceilingRate: 7830, boundApplied: null,
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("PastPriceChanges", () => {
  const raise = { direction: "raise" as const, measured: 9, roomsAfter: 2, usualRooms: 3, earned: 8000, usualEarned: 10000, softened: true };
  it("says whether past changes earned more and when HAVEN became more careful", () => {
    render(<PastPriceChanges learning={[raise, { ...raise, direction: "cut", measured: 1, earned: 11000, softened: false }]} />);
    expect(screen.getByText("9 rate raises: earned 20% less")).toBeTruthy();
    expect(screen.getByText(/HAVEN now suggests raises half as large/)).toBeTruthy();
    expect(screen.getByText("1 rate cut: earned 10% more")).toBeTruthy();
  });
  it("claims nothing without a fair comparison", () => {
    render(<PastPriceChanges learning={[]} />);
    expect(screen.getByText(/No approved rate change has enough similar nights/)).toBeTruthy();
  });
});

const nextDate = { ...recommendation, targetDate: "2026-09-19", recommendedRate: 6380, percentageChange: 10,
  occupancyBasis: "fact", projectedOccupancy: 50, demandTier: "moderate", reasoning: "Confirmed bookings only." };
const modelRunId = "11111111-1111-4111-8111-111111111111";
const endpoint = "/api/analytics/pricing-recommendations";

function pricing(overrides = {}, statuses = [201]) {
  const request = vi.fn(async (...[url]: [RequestInfo | URL, RequestInit?]) => {
    if (String(url).endsWith("/propose")) {
      const status = statuses.shift() ?? 500;
      return { ok: status === 201, status, json: async () => status === 201 ? { data: { submitted: 1 } }
        : { error: status === 409 ? "The pricing forecast changed. Refresh and review the latest recommendations." : "Select valid recommendations and rates before submitting." } };
    }
    return { ok: true, json: async () => ({ data: { modelRunId, recommendations: [recommendation, nextDate], ...overrides } }) };
  });
  vi.stubGlobal("fetch", request);
  return request;
}

describe("PredictivePricingPanel", () => {
  it("links the selected room and night to trends, evidence, and AI without exposing proposal controls to the Owner", async () => {
    pricing({ recommendations: [recommendation, nextDate, { ...nextDate, roomTypeId: "king", roomTypeName: "King" }] });
    render(<PredictivePricingPanel role="owner" explain={key => <span>{key}</span>} />);
    expect(screen.getByLabelText("Loading predictive pricing")).toBeTruthy();
    expect((await screen.findByRole("button", { name: "Calendar" })).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("85% expected")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add to proposal" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Why this rate?" }));
    expect(screen.getByText(/85% projected Friday occupancy/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Occupancy" }));
    fireEvent.click(screen.getByRole("button", { name: /Garden Twin, .*50% booked/ }));
    expect(screen.getByText("garden:2026-09-19")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Trends" }));
    const night = screen.getByRole("button", { name: /suggested .*50% booked/ });
    expect(night.getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(night, { key: "ArrowLeft" });
    expect(screen.getByText("garden:2026-09-18")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Room type" }), { target: { value: "king" } });
    expect(screen.getByText("king:2026-09-19")).toBeTruthy();
  });

  it("keeps a Manager's edits across view changes and sends only confirmed, valid rates", async () => {
    const request = pricing();
    render(<PredictivePricingPanel role="manager" canPropose />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to proposal" }));
    fireEvent.click(screen.getByRole("button", { name: "Trends" }));
    fireEvent.click(screen.getByRole("button", { name: /suggested .*50% booked/ }));
    fireEvent.click(screen.getByRole("button", { name: /Review selection/ }));
    const rate = screen.getByLabelText(/Nightly rate for Garden Twin/);
    for (const value of ["100", "7999", "7100.255"]) {
      fireEvent.change(rate, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(screen.getByRole("alert").textContent).toContain("two decimal places");
    }
    fireEvent.change(rate, { target: { value: "7100.25" } });
    fireEvent.click(screen.getByRole("button", { name: "Keep editing later" }));
    fireEvent.click(screen.getByRole("button", { name: /Review selection/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("₱7,100.25 per night")).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Send 1 rate to Owner" }));
    await waitFor(() => expect(screen.getByText(/proposal sent to the Owner/)).toBeTruthy());
    expect(request.mock.calls[1][0]).toBe(`${endpoint}/propose`);
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ modelRunId, recommendations: [
      { roomTypeId: recommendation.roomTypeId, targetDate: recommendation.targetDate, nightlyRate: 7100.25, reviewKey: recommendation.reviewKey }
    ] });
    expect(screen.queryByRole("button", { name: /Review selection/ })).toBeNull();
  });

  it("allows retry after a failure and clears stale proposals after a conflict", async () => {
    const request = pricing({}, [400, 409]);
    render(<PredictivePricingPanel canPropose />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to proposal" }));
    fireEvent.click(screen.getByRole("button", { name: /Review selection/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Send 1 rate to Owner" }));
    expect(await screen.findByText("Select valid recommendations and rates before submitting.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send 1 rate to Owner" }));
    expect(await screen.findByText("The pricing forecast changed. Refresh and review the latest recommendations.")).toBeTruthy();
    expect(request.mock.calls.map(([url]) => url)).toEqual([endpoint, endpoint + "/propose", endpoint + "/propose", endpoint]);
    expect(screen.queryByRole("button", { name: /Review selection/ })).toBeNull();
  });

  it("keeps pending nights out of a new proposal even outside the recent outcomes window", async () => {
    pricing({ outcomes: [], recommendations: [{ ...recommendation, pendingPlanId: "older-plan" }, nextDate] });
    render(<PredictivePricingPanel role="manager" canPropose />);
    expect(await screen.findByRole("button", { name: "View proposal" })).toBeTruthy();
    expect(screen.queryByText("Add to proposal")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Garden Twin, .*19/ }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add to proposal" }).disabled).toBe(false);
  });

  it("shows an existing pending proposal and blocks new proposals without a snapshot", async () => {
    pricing({ modelRunId: null, outcomes: [{ id: "pending", date: recommendation.targetDate, roomType: "Garden Twin", status: "pending", proposedRate: 6960, recordedNights: 0, recordedAverage: null }] });
    render(<PredictivePricingPanel role="manager" canPropose />);
    expect(await screen.findByRole("button", { name: "View proposal" })).toBeTruthy();
    expect(screen.queryByText("Add to proposal")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Garden Twin, .*19/ }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add to proposal" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Outcomes" }));
    expect(screen.getByText(/pending · ₱6,960/)).toBeTruthy();
  });
});
