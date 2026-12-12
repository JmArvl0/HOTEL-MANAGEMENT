import { describe, expect, it } from "vitest";
import { cancellationRefund, DEFAULT_OPERATIONAL_POLICY } from "./hotel-policy";
import { inclusiveTaxBreakdown } from "./accounting";
import { publicCancellationSummary, publicHotelTime, publicDepositEstimate, roomPriceTerms } from "./public-booking-information";
import { DEFAULT_DEPOSIT_POLICY } from "./booking";
describe("room card price terms", () => {
  const policy = DEFAULT_OPERATIONAL_POLICY; // full refund 14+ days, 50% at 7-13 days
  const cancellation = (today: string, overrides = {}) => roomPriceTerms({ ...policy, ...overrides }, "2027-01-20", today).cancellation;

  it("names only the charges the configured inclusive rates contain", () => {
    expect(roomPriceTerms(policy, undefined, "2027-01-01")).toEqual({ taxes: "Taxes and service charge included", cancellation: null });
    expect(roomPriceTerms({ ...policy, serviceChargeBp: 0 }, undefined, "2027-01-01").taxes).toBe("Taxes included");
    expect(roomPriceTerms({ ...policy, vatRateBp: 0 }, undefined, "2027-01-01").taxes).toBe("Service charge included");
    expect(roomPriceTerms({ ...policy, vatRateBp: 0, serviceChargeBp: 0 }, undefined, "2027-01-01").taxes).toBeNull();
  });
  it("matches the receipt: the breakdown comes out of the card total, never on top of it", () => {
    const tax = inclusiveTaxBreakdown(12800, policy.vatRateBp, policy.serviceChargeBp)!;
    expect(tax.grossTotal).toBe(12800);
    expect(tax.netSubtotal + tax.serviceCharge + tax.vatAmount).toBeCloseTo(12800, 2);
  });
  it("shows the free-cancellation deadline through its last day", () => {
    expect(cancellation("2026-12-12")).toBe("Free cancellation until Jan 6, 2027, 11:59 PM");
    expect(cancellation("2027-01-06")).toBe("Free cancellation until Jan 6, 2027, 11:59 PM");
  });
  it("shows the partial refund, then the non-refundable wording, outside the free window", () => {
    expect(cancellation("2027-01-07")).toBe("50% deposit refund if you cancel by Jan 13, 2027, 11:59 PM");
    expect(cancellation("2027-01-13")).toContain("50% deposit refund");
    expect(cancellation("2027-01-14")).toBe("Non-refundable deposit");
    expect(cancellation("2027-01-07", { cancellationPartialRefundBasisPoints: 0 })).toBe("Non-refundable deposit");
  });
  it("follows the configured policy instead of fixed days", () => {
    expect(cancellation("2027-01-17", { cancellationFullRefundDays: 3, cancellationPartialRefundDays: 1 })).toBe("Free cancellation until Jan 17, 2027, 11:59 PM");
  });
  it("agrees with the refund rule on every day before arrival", () => {
    for (let days = 0; days <= 20; days++) {
      const today = new Date(Date.UTC(2027, 0, 20 - days)).toISOString().slice(0, 10);
      const { basisPoints } = cancellationRefund(1000, days, policy);
      expect(cancellation(today)).toMatch(basisPoints === 10000 ? /^Free cancellation/ : basisPoints > 0 ? /^50% deposit refund/ : /^Non-refundable deposit$/);
    }
  });
});
describe("public policy information", () => {
  it("estimates the configured percentage deposit with centavo rounding", () => {
    expect(publicDepositEstimate(12800, DEFAULT_DEPOSIT_POLICY)).toBe(3840);
    expect(publicDepositEstimate(100.05, DEFAULT_DEPOSIT_POLICY)).toBe(30.02);
  });
  it("caps a fixed deposit at the stay total", () => {
    expect(publicDepositEstimate(100, { ...DEFAULT_DEPOSIT_POLICY, calculationType: "fixed", fixedAmount: 500 })).toBe(100);
  });
  it("does not advertise a deposit when the policy is disabled", () => {
    expect(publicDepositEstimate(12800, { ...DEFAULT_DEPOSIT_POLICY, enabled: false })).toBeNull();
  });
  it("describes all configured cancellation tiers and the hotel timezone", () => {
    const text = publicCancellationSummary({ ...DEFAULT_OPERATIONAL_POLICY, cancellationFullRefundDays: 7, cancellationPartialRefundDays: 3, cancellationPartialRefundBasisPoints: 5000 });
    expect(text).toContain("7 or more"); expect(text).toContain("3–6 days"); expect(text).toContain("50%"); expect(text).toContain("Fewer than 3"); expect(text).toContain("Asia/Manila");
  });
  it("omits empty tiers when refund thresholds coincide or start at zero", () => {
    const text = publicCancellationSummary({ ...DEFAULT_OPERATIONAL_POLICY, cancellationFullRefundDays: 0, cancellationPartialRefundDays: 0 });
    expect(text).not.toContain("–-1"); expect(text).not.toContain("Fewer than 0"); expect(text).toContain("0 or more");
  });
  it("formats hotel wall-clock times without using the viewer timezone", () => { expect(publicHotelTime("14:00")).toBe("2:00 PM"); });
});
