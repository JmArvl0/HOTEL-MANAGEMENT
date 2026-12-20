import { describe, expect, it } from "vitest";
import { userMessage } from "@/lib/errors";
import { daysBitmask } from "@/lib/days-of-week";
import { arrivalTerms, isBookable, stayBlock, stayBlockFromError, stayBlockMessage, stayChangeBlock, stayRuleProposal, stayRuleSentence, stayRuleState, type StayRuleTerms } from "@/lib/stay-rules";

const minimum = (min_nights: number, extra: Partial<StayRuleTerms> = {}): StayRuleTerms =>
  ({ kind: "min_stay", start_date: "2026-12-24", end_date: "2027-01-02", days_of_week: 127, room_type_ids: null, min_nights, ...extra });
const closed = (date: string, extra: Partial<StayRuleTerms> = {}): StayRuleTerms =>
  ({ kind: "closed_to_arrival", start_date: date, end_date: date, days_of_week: 127, room_type_ids: null, min_nights: null, ...extra });
const stay = (checkIn: string, checkOut: string) => ({ checkIn, checkOut });

describe("stay rules", () => {
  it("looks at the arrival date only, both ends included", () => {
    const rules = [minimum(2)];
    expect(stayBlock(rules, "king", stay("2026-12-23", "2026-12-25"))).toBeNull();
    expect(stayBlock(rules, "king", stay("2026-12-24", "2026-12-25"))).toEqual({ reason: "STAY_MIN_NIGHTS", minimum: 2 });
    expect(stayBlock(rules, "king", stay("2027-01-02", "2027-01-03"))).toEqual({ reason: "STAY_MIN_NIGHTS", minimum: 2 });
    expect(stayBlock(rules, "king", stay("2027-01-03", "2027-01-04"))).toBeNull();
    expect(stayBlock(rules, "king", stay("2026-12-24", "2026-12-26"))).toBeNull();
  });
  it("lets guests stay through and leave on a closed date", () => {
    const rules = [closed("2026-12-25")];
    expect(stayBlock(rules, "king", stay("2026-12-25", "2026-12-30"))).toEqual({ reason: "STAY_CLOSED_TO_ARRIVAL", date: "2026-12-25" });
    expect(stayBlock(rules, "king", stay("2026-12-24", "2026-12-27"))).toBeNull();
    expect(stayBlock(rules, "king", stay("2026-12-24", "2026-12-25"))).toBeNull();
  });
  it("keeps to the weekdays and room types, and the strictest rule wins", () => {
    const fridays = [minimum(3, { days_of_week: daysBitmask(["Fri"]) })];
    expect(arrivalTerms(fridays, "king", "2026-12-25").minNights).toBe(3);
    expect(arrivalTerms(fridays, "king", "2026-12-26").minNights).toBe(1);
    const mixed = [minimum(2), minimum(5, { room_type_ids: ["suite"] }), closed("2026-12-31")];
    expect(arrivalTerms(mixed, "king", "2026-12-24")).toEqual({ closed: false, minNights: 2 });
    expect(arrivalTerms(mixed, "suite", "2026-12-24")).toEqual({ closed: false, minNights: 5 });
    expect(stayBlock(mixed, "suite", stay("2026-12-31", "2027-01-01"))?.reason).toBe("STAY_CLOSED_TO_ARRIVAL");
  });
  it("checks a guest change only for what changes", () => {
    const rules = [minimum(5), closed("2026-12-24")];
    const booked = { ...stay("2026-12-24", "2026-12-27"), roomType: "King" };
    const change = (checkIn: string, checkOut: string, roomType = "King") => stayChangeBlock(rules, booked, { checkIn, checkOut, roomType, roomTypeId: roomType });
    expect(change("2026-12-24", "2026-12-27", "Suite")).toBeNull();
    expect(change("2026-12-24", "2026-12-28")).toBeNull();
    expect(change("2026-12-24", "2026-12-26")).toEqual({ reason: "STAY_MIN_NIGHTS", minimum: 5 });
    expect(change("2026-12-24", "2026-12-30", "Suite")?.reason).toBe("STAY_CLOSED_TO_ARRIVAL");
    expect(change("2026-12-25", "2026-12-27")).toEqual({ reason: "STAY_MIN_NIGHTS", minimum: 5 });
    expect(change("2026-12-25", "2026-12-30")).toBeNull();
  });
  it("turns database reasons into messages every screen may show", () => {
    expect(stayBlockFromError("STAY_MIN_NIGHTS:2")).toEqual({ reason: "STAY_MIN_NIGHTS", minimum: 2 });
    expect(stayBlockFromError("ROOM_TYPE_UNAVAILABLE")).toBeNull();
    for (const [raw, text] of [["STAY_MIN_NIGHTS:12", "Needs at least 12 nights for these dates."], ["STAY_CLOSED_TO_ARRIVAL:2026-12-24", "No check-in on Dec 24."]]) {
      expect(stayBlockMessage(stayBlockFromError(raw)!)).toBe(text);
      expect(userMessage(text, "hidden")).toBe(text);
    }
    expect(userMessage("No check-in on Dec 24. select * from users", "hidden")).toBe("hidden");
  });
  it("keeps sold out and not allowed apart", () => {
    expect(isBookable({ availableUnits: 2 })).toBe(true);
    expect(isBookable({ availableUnits: 0 })).toBe(false);
    expect(isBookable({ availableUnits: 2, stayBlock: { reason: "STAY_MIN_NIGHTS", minimum: 2 } })).toBe(false);
  });
  it("describes a rule in one sentence", () => {
    expect(stayRuleSentence(minimum(2), [])).toBe("Guests arriving Dec 24, 2026 to Jan 2, 2027 must stay at least 2 nights, all rooms.");
    expect(stayRuleSentence(closed("2026-12-25", { room_type_ids: ["k"], days_of_week: daysBitmask(["Fri"]) }), [{ id: "k", name: "King" }]))
      .toBe("No check-in Dec 25, 2026 (Fri only), King. Guests already staying can stay through.");
  });
  it("names the status from dates", () => {
    const rule = { status: "active" as const, start_date: "2026-12-24", end_date: "2027-01-02" };
    expect(["2026-12-20", "2026-12-24", "2027-01-03"].map(today => stayRuleState(rule, today).label)).toEqual(["Scheduled", "Active", "Ended"]);
  });
  it("validates a proposal", () => {
    const good = { kind: "min_stay", startDate: "2026-12-24", endDate: "2027-01-02", daysOfWeek: 127, roomTypeIds: [], minNights: "2", reason: "Holidays" };
    expect(stayRuleProposal.safeParse(good).success).toBe(true);
    expect(stayRuleProposal.safeParse({ ...good, kind: "closed_to_arrival", minNights: null }).success).toBe(true);
    for (const bad of [{ minNights: "" }, { minNights: 1 }, { minNights: 31 }, { endDate: "2026-12-23" }, { endDate: "2029-12-24" }, { daysOfWeek: 0 }, { reason: "x" },
      { endDate: "2026-12-24", daysOfWeek: daysBitmask(["Mon"]) }]) expect(stayRuleProposal.safeParse({ ...good, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
});
