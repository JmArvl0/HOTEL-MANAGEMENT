// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ManagerOutlookView } from "./manager-outlook-panel";
import type { ManagerOutlook } from "@/lib/manager-outlook";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const dates = ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"];
const outlook = (over: Partial<ManagerOutlook> = {}): ManagerOutlook => ({
  today: dates[0],
  nights: dates.map((date, index) => ({ date, rooms: 10, booked: index, bookedPct: index * 10, predictedPct: null })),
  forecastReady: false,
  cleaning: dates.map((date, index) => ({ date, tasks: index ? 3 : 0, hours: index === 1 ? 9 : index === 2 ? 3 : null, staffHours: index === 3 ? 0 : 8, staff: index === 3 ? 0 : 1,
    cover: index === 0 ? "quiet" : index === 1 ? "short" : index === 2 ? "covered" : index === 3 ? "no_staff" : "unknown" })),
  cleaningNote: "Some days show tasks only.",
  reviews: { items: [{ id: "v1", rating: 2, comment: "Aircon was loud all night.", guestName: "Maria S.", roomType: "Deluxe", createdAt: "2026-12-18T02:00:00Z" }], average: 3.7, count: 3, days: 30 },
  ...over,
});

describe("Manager week ahead", () => {
  it("shows the busiest booked night and explains that the forecast line needs history", () => {
    const { container } = render(<ManagerOutlookView data={outlook()} onOpen={vi.fn()} />);
    expect(screen.getByText(/Most booked.*Dec 25.*60%/)).toBeTruthy();
    expect(screen.getByText(/Booked rooms only/)).toBeTruthy();
    expect(screen.getByText(/expected line appears once/)).toBeTruthy();
    expect(container.querySelector("path[data-series=predictedPct]")).toBeNull();
  });

  it("labels each cleaning day in words, never by colour alone", () => {
    render(<ManagerOutlookView data={outlook()} onOpen={vi.fn()} />);
    const table = within(screen.getByRole("table", { hidden: true }));
    for (const label of ["Short by 1 h", "Covered", "No shifts", "Hours unknown", "No cleaning"]) expect(table.getAllByText(label).length).toBeGreaterThan(0);
    expect(table.getByText("9 h needed · 8 h scheduled")).toBeTruthy();
    expect(table.getByText("3 tasks · 0 h scheduled")).toBeTruthy();
  });

  it("spotlights low ratings first and lets each chart bar select the right review", () => {
    const data = outlook();
    data.reviews.items.unshift({ ...data.reviews.items[0], id: "newer", guestName: "Ana C.", rating: 5,
      comment: "Excellent breakfast.", createdAt: "2026-12-19T11:00:00Z" });
    render(<ManagerOutlookView data={data} onOpen={vi.fn()} />);
    const feedback = within(screen.getByRole("region", { name: "Guest feedback" }));
    expect(feedback.getByText("Aircon was loud all night.")).toBeTruthy();
    fireEvent.click(feedback.getByRole("button", { name: /5 out of 5 stars · Ana/ }));
    expect(feedback.getByText("Excellent breakfast.")).toBeTruthy();
    fireEvent.click(feedback.getByRole("button", { name: "Low ratings" }));
    expect(feedback.queryByText("Excellent breakfast.")).toBeNull();
    fireEvent.click(feedback.getByRole("button", { name: "Read review" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Aircon was loud all night.")).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Next review" })).toBeNull();
  });

  it("shows masked reviews with the rating in words and links to the forecast and schedule", () => {
    const onOpen = vi.fn();
    render(<ManagerOutlookView data={outlook()} onOpen={onOpen} />);
    expect(screen.getByText(/2\/5 · Low rating/)).toBeTruthy();
    expect(screen.getByText(/Maria S. · Deluxe/)).toBeTruthy();
    expect(screen.getByText(/3\.7 \/ 5 · 3 reviews/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Forecast/ }));
    fireEvent.click(screen.getByRole("button", { name: /Open handover/ }));
    expect(onOpen.mock.calls).toEqual([["forecast"], ["handover"]]);
  });

  it("says plainly when there are no reviews yet", () => {
    render(<ManagerOutlookView data={outlook({ reviews: { items: [], average: null, count: 0, days: 30 } })} onOpen={vi.fn()} />);
    expect(screen.getByText(/No guest reviews yet/)).toBeTruthy();
  });

  it("selects occupancy and staffing by date without pretending missing nights have estimates", () => {
    const data = outlook();
    data.nights[1].predictedPct = 45;
    data.nights[3].predictedPct = 60;
    data.forecastReady = true;
    data.cleaning.reverse();
    const { container } = render(<ManagerOutlookView data={data} onOpen={vi.fn()} />);
    const select = screen.getByRole("button", { name: /Dec 20/ });
    fireEvent.click(select);
    expect(select.getAttribute("aria-pressed")).toBe("true");
    const detail = within(container.querySelector<HTMLElement>("[aria-live]")!);
    expect(detail.getByText("45%")).toBeTruthy();
    expect(detail.getByText("1 of 10 rooms")).toBeTruthy();
    expect(detail.getByText("Short by 1 h")).toBeTruthy();
    const path = container.querySelector("path[data-series=predictedPct]")?.getAttribute("d");
    expect(path?.match(/M/g)).toHaveLength(2);
    expect(path).not.toContain("L");
    fireEvent.click(screen.getByRole("button", { name: /Dec 21/ }));
    expect(detail.getByText("Unavailable")).toBeTruthy();
    expect(detail.getByText("Covered")).toBeTruthy();
  });
});
