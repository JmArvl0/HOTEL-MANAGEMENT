import { describe, expect, it } from "vitest";
import { bookedPromo, promoCodeInput, promoCodeProposal, promoLines, promoOffer, promoReason, promoReasonMessage, promoSentence, promoState, type PromoTerms } from "./promo-codes";
import { userMessage } from "./errors";
import { netFrozenRates } from "./rate-plans";
import { agreedNightPrice } from "./analytics/revenue";

const proposal = { code: " summer-20 ", discountType: "percent", discountValue: "20", bookFrom: "2026-12-20", bookTo: "2026-12-31", stayFrom: "2026-12-20", stayTo: "2027-03-31",
  roomTypeIds: [], minNights: "", minRoomAmount: "", maxUses: "50", maxUsesPerGuest: "1", reason: "Low season" };
const problem = (extra: object) => promoCodeProposal.safeParse({ ...proposal, ...extra }).error?.issues[0].path[0];

describe("promo code terms", () => {
  it("cleans the code and reads blank limits as no limit", () => {
    expect(promoCodeProposal.parse(proposal)).toMatchObject({ code: "SUMMER-20", discountValue: 20, minNights: null, minRoomAmount: null, maxUses: 50, maxUsesPerGuest: 1 });
  });
  it.each([
    [{ code: "A" }, "code"], [{ code: "BAD CODE" }, "code"], [{ discountValue: "100" }, "discountValue"], [{ discountValue: "0" }, "discountValue"],
    [{ discountType: "fixed", discountValue: "10.005" }, "discountValue"], [{ bookTo: "2026-12-01" }, "bookTo"], [{ stayTo: "2026-12-01" }, "stayTo"],
    [{ stayTo: "" }, "stayTo"], [{ maxUses: "0" }, "maxUses"], [{ minNights: "1.5" }, "minNights"], [{ reason: "" }, "reason"],
  ])("refuses %j", (extra, field) => expect(problem(extra)).toBe(field));
  it("allows a fixed discount above 99 pesos", () => expect(problem({ discountType: "fixed", discountValue: "500" })).toBeUndefined());
  it("accepts lower-case typing", () => expect(promoCodeInput.parse(" save10 ")).toBe("SAVE10"));
});

describe("promo code wording", () => {
  const terms: PromoTerms = { discount_type: "percent", discount_value: 20, book_from: "2026-12-20", book_to: "2026-12-31", stay_from: "2026-12-20", stay_to: "2027-03-31",
    room_type_ids: ["king"], min_nights: 2, min_room_amount: 3000, max_uses: 50, max_uses_per_guest: null };
  it("describes the whole offer in plain words", () => {
    const sentence = promoSentence(terms, [{ id: "king", name: "King Suite" }]);
    expect(sentence).toContain("20% off the room charge for King Suite.");
    expect(sentence).toContain("at least 2 nights and a room charge of ₱3,000 or more");
    expect(sentence).toContain("50 uses in total, no limit per guest.");
    expect(sentence).not.toContain("—");
    expect(promoSentence({ ...terms, room_type_ids: null, min_nights: null, min_room_amount: null }, [])).toContain("all room types");
  });
  it("gives every refusal its own message, and each can reach the guest", () => {
    const reasons = ["UNKNOWN", "ENDED", "NOT_STARTED", "ROOM_TYPE", "STAY_DATES", "MIN_NIGHTS", "MIN_AMOUNT", "ALREADY_USED", "USED_UP"].map(name => `PROMO_${name}`);
    const messages = reasons.map(reason => promoReasonMessage(reason));
    expect(new Set(messages).size).toBe(reasons.length);
    for (const message of messages) expect(userMessage(message, "fallback")).toBe(message);
    expect(promoReasonMessage("PROMO_MIN_NIGHTS", 3)).toBe("Stay at least 3 nights to use this code.");
    expect(promoReason("P0001: PROMO_USED_UP")).toBe("PROMO_USED_UP");
    expect(promoReason("HOLD_LIMIT_REACHED")).toBeUndefined();
  });
  it("shows states that follow from dates and uses", () => {
    const promo = { status: "active" as const, book_from: "2026-12-20", book_to: "2026-12-31", stay_to: "2027-03-31", max_uses: 2, uses: 0 };
    const label = (extra: object, today = "2026-12-21") => promoState({ ...promo, ...extra }, today).label;
    expect([label({}), label({}, "2026-12-19"), label({}, "2027-01-01"), label({ uses: 2 }), label({ status: "retired" }), label({ status: "pending" })])
      .toEqual(["Active", "Scheduled", "Ended", "Used up", "Stopped", "Waiting for approval"]);
  });
});

describe("a booking's frozen discount", () => {
  const booking = { promo_snapshot: { code: "SAVE15", discountType: "percent", discountValue: 15, discountedTo: "2026-12-23" }, discount_amount: "150.01" };
  it("adds price lines only when the booking has a code", () => {
    expect(bookedPromo(booking)).toEqual({ code: "SAVE15", offer: "15% off", discount: 150.01 });
    expect(promoLines(bookedPromo(booking), 1000.05)).toEqual([{ label: "Room charge", amount: 1000.05 }, { label: "Promo SAVE15", amount: -150.01 }]);
    expect(bookedPromo({ promo_snapshot: null, discount_amount: 0 })).toBeNull();
    expect(promoLines(null, 1000)).toEqual([]);
    expect(promoOffer("fixed", "500.00")).toBe("₱500 off");
  });

  const nights = ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"].map(date => ({ date, rate: 333.35 }));
  it("spreads the discount over its nights to the centavo and leaves added nights alone", () => {
    const net = netFrozenRates({ ...booking, nightly_rates: nights });
    expect(Math.round(net.reduce((sum, night) => sum + night.rate, 0) * 100)).toBe(133340 - 15001);
    expect(net[3].rate).toBe(333.35);
    expect(netFrozenRates({ nightly_rates: nights })).toEqual(nights);
  });
  it("revenue counts what the guest pays", () => {
    const price = agreedNightPrice({ ...booking, nightly_rates: nights, room_type: "King", check_in: "2026-12-20", check_out: "2026-12-24", total: 1183.39 });
    expect(["2026-12-20", "2026-12-21", "2026-12-22"].reduce((sum, date) => sum + price.at(date)!, 0)).toBe(100005 - 15001);
  });
});
