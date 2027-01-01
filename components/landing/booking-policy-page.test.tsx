// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BookingPolicyPage, refundTiers } from "./booking-policy-page";
import { WebsiteFooter } from "./website-footer";
import { DEFAULT_OPERATIONAL_POLICY } from "@/lib/hotel-policy";
import { CHOOSE_DATES_EVENT } from "@/components/booking/availability-guide";
import { resetPublicStayForTesting, savePublicStay } from "@/lib/public-stay";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import type { PublicBookingInformation } from "@/lib/public-booking-information";

const information: PublicBookingInformation = {
  deposit: { enabled: true, calculationType: "percentage", percentageBasisPoints: 3500, fixedAmount: 0, holdMinutes: 18, remainingBalanceDue: "Balance due on arrival" },
  operations: { ...DEFAULT_OPERATIONAL_POLICY, checkInTime: "14:00", checkOutTime: "11:00", minimumBookingAge: 21, vatRateBp: 900, serviceChargeBp: 800, cancellationFullRefundDays: 10, cancellationPartialRefundDays: 3, cancellationPartialRefundBasisPoints: 2500 },
};
const show = (over: Partial<PublicBookingInformation["operations"]> = {}, deposit: Partial<PublicBookingInformation["deposit"]> = {}) =>
  render(<BookingPolicyPage content={DEFAULT_WEBSITE_CONTENT} information={{ deposit: { ...information.deposit, ...deposit }, operations: { ...information.operations, ...over } }} />);
const section = (name: RegExp) => within(screen.getByRole("region", { name }));
const slider = () => screen.getByRole("slider", { name: "Day you cancel" }) as HTMLInputElement;
const keep = (checkIn: string, checkOut: string) => savePublicStay({ checkIn, checkOut, guests: 2 });

// 7:30 AM on December 24 in Manila, still December 23 in UTC.
beforeEach(() => {
  resetPublicStayForTesting();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-12-23T23:30:00Z");
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
afterEach(() => { cleanup(); vi.useRealTimers(); window.history.replaceState(null, "", "/"); });

describe("booking policy page", () => {
  it("answers pay, cancel, arrive and leave from the configured policy", () => {
    const { container } = show();
    const nav = within(screen.getByRole("navigation", { name: "On this page" }));
    expect(nav.getAllByRole("link").map(link => link.querySelector("b")!.textContent)).toEqual(["35% now", "Free 10+ days before", "From 2:00 PM", "By 11:00 AM"]);
    for (const link of container.querySelectorAll('a[href^="#"]')) expect(document.getElementById(link.getAttribute("href")!.slice(1))).toBeTruthy();
    const pay = section(/^Paying/);
    expect(pay.getByText("65% later")).toBeTruthy();
    expect(pay.getByText(/for 18 minutes/)).toBeTruthy();
    expect(pay.getByText("Balance due on arrival")).toBeTruthy();
    expect(pay.getByText("9% VAT and 8% service charge")).toBeTruthy();
    expect(section(/^Arriving/).getByText("If you do not arrive, the deposit is not returned.")).toBeTruthy();
    expect(section(/^Arriving/).getByText("Hotel time (Asia/Manila)")).toBeTruthy();
    expect(section(/^Arriving/).getByText(/aged 21 or older/)).toBeTruthy();
    expect(section(/^Arriving/).getByText(/government-issued ID/)).toBeTruthy();
    fireEvent.click(nav.getByRole("link", { name: /^Leave/ }));
    expect(section(/^Leaving/).getByText("Hotel time (Asia/Manila)")).toBeTruthy();
    expect(section(/^Leaving/).getByText(/Early departures/)).toBeTruthy();
  });

  it("handles fixed and disabled deposits without promising a percentage or confirmation", () => {
    show({}, { calculationType: "fixed", fixedAmount: 1500 });
    expect(section(/^Paying/).getByRole("heading", { name: /1,500.00 deposit/ })).toBeTruthy();
    expect(screen.queryByText(/% now|% later/)).toBeNull();
    cleanup();
    show({}, { enabled: false });
    expect(screen.getByText(/Online deposit reservations are currently unavailable/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Estimate my payment" })).toBeNull();
    expect(screen.queryByText(/your booking is confirmed/)).toBeNull();
  });

  it("shows what comes back on any day when no dates are chosen", () => {
    show();
    const cancel = section(/^Cancelling/);
    const answer = () => cancel.getByText(/^If you cancel/).parentElement!.textContent;
    expect(answer()).toContain("10 days before check-in100% back");
    fireEvent.change(slider(), { target: { value: Number(slider().max) - 9 } });
    expect(answer()).toMatch(/9 days before check-in25% back.*1,000.*250/);
    fireEvent.change(slider(), { target: { value: Number(slider().max) - 2 } });
    expect(slider().getAttribute("aria-valuetext")).toBe("If you cancel 2 days before check-in: No refund");
    fireEvent.change(slider(), { target: { value: slider().max } });
    expect(answer()).toContain("If you cancel on check-in day");
  });

  it("uses the chosen dates and hotel time, and cannot go back before today", () => {
    keep("2027-01-02", "2027-01-04"); // 9 days after December 24 in Manila
    show();
    const cancel = section(/^Cancelling/);
    expect(cancel.getByText("If you cancel today").parentElement!.textContent).toContain("25% back");
    expect(cancel.getByText("Ended Dec 23")).toBeTruthy();
    expect(cancel.getByText("Until Dec 30, 11:59 PM")).toBeTruthy();
    expect(cancel.getByText("From Dec 31")).toBeTruthy();
    fireEvent.change(slider(), { target: { value: 0 } });
    expect(cancel.getByText("If you cancel today")).toBeTruthy();
    fireEvent.change(slider(), { target: { value: Number(slider().max) - 2 } });
    expect(cancel.getByText("If you cancel on Thu, Dec 31").parentElement!.textContent).toContain("No refund");
  });

  it("ignores past dates and opens the shared date editor", () => {
    keep("2026-12-20", "2026-12-22");
    show();
    const open = vi.fn();
    window.addEventListener(CHOOSE_DATES_EVENT, open, { once: true });
    fireEvent.click(screen.getByRole("button", { name: "Add dates" }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("keeps refund tiers in line with the cancellation rules", () => {
    const tiers = (over: Partial<PublicBookingInformation["operations"]>) => refundTiers({ ...information.operations, ...over }, 30).map(({ percent, from, to }) => [percent, from, to]);
    expect(tiers({})).toEqual([[100, 30, 10], [25, 9, 3], [0, 2, 0]]);
    expect(tiers({ cancellationPartialRefundDays: 10 })).toEqual([[100, 30, 10], [0, 9, 0]]);
    expect(tiers({ cancellationPartialRefundBasisPoints: 0 })).toEqual([[100, 30, 10], [0, 9, 0]]);
    expect(tiers({ cancellationPartialRefundDays: 0 })).toEqual([[100, 30, 10], [25, 9, 0]]);
    expect(refundTiers({ ...information.operations, cancellationFullRefundDays: 1, cancellationPartialRefundDays: 0 }, 8).map(tier => tier.when)).toEqual(["1 day or more before", "On check-in day"]);
    expect(tiers({ cancellationFullRefundDays: 0, cancellationPartialRefundDays: 0 })).toEqual([[100, 30, 0]]);
  });

  it("uses the published contact and leaves out an ID that is not required", () => {
    const content = { ...DEFAULT_WEBSITE_CONTENT, contact: { ...DEFAULT_WEBSITE_CONTENT.contact, email: "reservations@example.com" } };
    render(<BookingPolicyPage content={content} information={{ ...information, operations: { ...information.operations, validIdRequired: false } }} />);
    expect(screen.getByRole("link", { name: "Email our team" }).getAttribute("href")).toBe("mailto:reservations@example.com");
    expect(screen.getByRole("link", { name: "Read the FAQ" }).getAttribute("href")).toBe("/#faq");
    expect(screen.queryByText(/government-issued ID/)).toBeNull();
  });

  it("keeps separate booking policy and privacy links in the footer", () => {
    render(<WebsiteFooter content={DEFAULT_WEBSITE_CONTENT} />);
    const footer = within(screen.getByRole("navigation", { name: "Footer" }));
    expect(footer.getByRole("link", { name: "Booking policy" }).getAttribute("href")).toBe("/booking-policy");
    expect(footer.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy");
  });
});

describe("date-aware policy, estimates and answers", () => {
  const open = (name: string) => {
    fireEvent.click(screen.getByRole("button", { name }));
    return within(screen.getByRole("dialog"));
  };

  it("covers same-day arrivals with no period left to select", () => {
    keep("2026-12-24", "2026-12-25");
    show();
    expect(screen.queryByRole("slider")).toBeNull();
    const cancel = section(/^Cancelling/);
    expect(cancel.getByText("If you cancel today").parentElement!.textContent).toContain("No refund");
    expect(cancel.getAllByRole<HTMLButtonElement>("button").filter(button => button.disabled)).toHaveLength(2);
  });

  it("shows the full horizon of a future stay and lets a guest compare refund periods", () => {
    keep("2027-03-04", "2027-03-06");
    show();
    const cancel = section(/^Cancelling/);
    expect(slider().max).toBe("70");
    expect(slider().value).toBe("0");
    fireEvent.click(cancel.getByRole("button", { name: /25% back/ }));
    expect(slider().getAttribute("aria-valuetext")).toContain("Feb 23: 25% back");
    fireEvent.click(cancel.getByRole("button", { name: /100% back/ }));
    expect(slider().value).toBe("0");
  });

  it("uses eligible base rates and retains the dates in the search link", () => {
    keep("2026-12-28", "2026-12-30");
    render(<BookingPolicyPage information={information} content={DEFAULT_WEBSITE_CONTENT} rates={[
      { id: "single", name: "Single", capacity: 1, rate: 500 },
      { id: "double", name: "Double", capacity: 2, rate: 3000 },
    ]} />);
    const estimate = open("Estimate my payment");
    expect(estimate.queryByText(/Single/)).toBeNull();
    expect(estimate.getByText(/Double/)).toBeTruthy();
    expect(estimate.getByText("₱2,100")).toBeTruthy();
    expect(estimate.getByText("₱3,900")).toBeTruthy();
    expect(estimate.getByRole("link", { name: "Check rooms" }).getAttribute("href"))
      .toBe("/booking/search?checkIn=2026-12-28&checkOut=2026-12-30&guests=2");
    fireEvent.change(estimate.getByRole("combobox"), { target: { value: "enter" } });
    fireEvent.change(estimate.getByRole("textbox"), { target: { value: "2000" } });
    expect(estimate.getByText("₱700")).toBeTruthy();
  });

  it("caps a fixed deposit at the quoted total and rejects malformed amounts", () => {
    show({}, { calculationType: "fixed", fixedAmount: 1500 });
    const estimate = open("Estimate my payment");
    const field = estimate.getByRole("textbox");
    for (const value of ["-50", "0", "25.123", "1e5"]) {
      fireEvent.change(field, { target: { value } });
      expect(estimate.getByRole("alert")).toBeTruthy();
      expect(estimate.queryByText("Remaining balance")).toBeNull();
    }
    fireEvent.change(field, { target: { value: "1299.99" } });
    expect(estimate.getByText("₱0")).toBeTruthy();
    expect(estimate.getAllByText("₱1,299.99")).toHaveLength(2);
  });

  it("does not apply the deposit percentage a second time to money paid", () => {
    show();
    const estimate = open("Estimate refund");
    fireEvent.change(estimate.getByRole("textbox"), { target: { value: "101.02" } });
    fireEvent.click(estimate.getByRole("button", { name: /25% back/ }));
    expect(estimate.getByText("₱25.26")).toBeTruthy();
    expect(estimate.getByText("₱75.76")).toBeTruthy();
    fireEvent.click(estimate.getByRole("button", { name: /No refund/ }));
    expect(estimate.getByText("₱0")).toBeTruthy();
  });

  it("searches published questions and answers and recovers after no matches", () => {
    const content = { ...DEFAULT_WEBSITE_CONTENT, customFaq: [{ question: "Is parking available?", answer: "Ask the valet at arrival." }] };
    const { rerender } = render(<BookingPolicyPage content={content} information={information} />);
    const field = screen.getByRole("textbox", { name: "Search questions" });
    fireEvent.change(field, { target: { value: "valet PARKING" } });
    expect(screen.getByText("Is parking available?").closest("details")?.open).toBe(true);
    fireEvent.change(field, { target: { value: "not-a-match" } });
    expect(screen.getByText(/No matching questions/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show all questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Refunds" }));
    expect(screen.getByText("What are the cancellation terms?")).toBeTruthy();
    expect(screen.queryByText("Is parking available?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All topics" }));
    expect(screen.getByText("Is parking available?")).toBeTruthy();
    rerender(<BookingPolicyPage content={{ ...content, pageVisibility: { ...content.pageVisibility, faq: false } }} information={information} />);
    expect(screen.queryByText("Is parking available?")).toBeNull();
    expect(screen.queryByRole("link", { name: "Read the FAQ" })).toBeNull();
    expect(screen.getByText("What are the cancellation terms?")).toBeTruthy();
  });
});
