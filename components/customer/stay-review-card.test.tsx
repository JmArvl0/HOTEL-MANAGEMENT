// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StayReviewCard } from "./stay-review-card";

const stay = { reservationId: "r101", guestName: "Inez R.", roomType: "Garden Twin", stayLabel: "Dec 2026", privateDates: "Dec 1–4, 2026" };
const comment = "Our room faced the courtyard.";
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Postcard review", () => {
  it("checks trimmed length, previews public fields only and submits once after confirmation", async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ data: { ok: true } }, { status: 201 }));
    vi.stubGlobal("fetch", request);
    render(<StayReviewCard {...stay} existing={null} />);
    click("Preview review");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /1 star/ }));
    fireEvent.click(screen.getByRole("radio", { name: /2 stars/ }));
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "  quiet  " } });
    click("Preview review");
    expect(screen.getByRole("alert").textContent).toContain("10 characters");
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: " " + comment + " " } });
    click("Preview review");
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(comment)).toBeTruthy();
    expect(dialog.getByText(/Inez R. · Garden Twin/)).toBeTruthy();
    expect(dialog.queryByText(/r101|Dec 1–4/)).toBeNull();
    click("Edit review");
    expect(screen.getByRole("textbox")).toHaveProperty("value", " " + comment + " ");
    expect(request).not.toHaveBeenCalled();
    click("Preview review");
    click("Publish review");
    expect(await screen.findByText("Review published")).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("/api/account/reviews", expect.objectContaining({
      method: "POST", body: JSON.stringify({ reservationId: stay.reservationId, rating: 2, comment }),
    }));
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("rechecks a failed read before offering the form, keeping an existing review final", async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ data: { id: "i", rating: 4, comment } }));
    vi.stubGlobal("fetch", request);
    render(<StayReviewCard {...stay} existing={null} unavailable />);
    expect(screen.queryByRole("textbox")).toBeNull();
    click("Try again");
    expect(await screen.findByText(comment)).toBeTruthy();
    expect(request.mock.calls[0][0]).toBe("/api/account/reviews?reservationId=r101");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("recovers the saved review if another tab already published it", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "This stay already has a review." }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ data: { rating: 3, comment: "Our original review." } }));
    vi.stubGlobal("fetch", request);
    render(<StayReviewCard {...stay} existing={null} />);
    fireEvent.click(screen.getByRole("radio", { name: /5 stars/ }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: comment } });
    click("Preview review");
    click("Publish review");
    expect(await screen.findByText("Our original review.")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/account/reviews", "/api/account/reviews?reservationId=r101"]);
  });

  it("keeps the draft after a failed publish and shows the privacy explanation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "Unable to save your review." }, { status: 500 })));
    render(<StayReviewCard {...stay} existing={null} />);
    fireEvent.click(screen.getByRole("button", { name: /What’s public/ }));
    expect(within(screen.getByRole("dialog")).getByText(/booking reference/)).toBeTruthy();
    click("Back to review");
    fireEvent.click(screen.getByRole("radio", { name: /5 stars/ }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: comment } });
    click("Preview review");
    click("Publish review");
    expect(await screen.findByRole("alert")).toBeTruthy();
    click("Edit review");
    expect(screen.getByRole("textbox")).toHaveProperty("value", comment);
  });
});
