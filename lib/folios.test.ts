import { describe, expect, it } from "vitest";
import { balanceAfter, buildFolios, fixKinds, fixRequest, folioTone, isDue, mostFor, readAmount, whenOf, type FolioSource } from "@/lib/folios";

const today = "2026-12-22";
const stay = (id: string, status: string, check_out: string, room_number: string | null = "508") => ({ id, status, check_in: "2026-12-19", check_out, room_number });
const invoice = (id: string, amount: number, paid: number, credit = 0, status = "partial") => ({ id: `I-${id}`, reservation_id: id, guest_name: id, amount: String(amount), paid: String(paid), balance: String(Math.max(amount - paid, 0)), credit_balance: String(credit), status });
const source = (part: Partial<FolioSource>): FolioSource => ({ invoices: [], stays: [], charges: [], adjustments: [], nights: [], ...part });

describe("folio rules", () => {
  it("groups a folio by when the guest leaves", () => {
    expect(whenOf(stay("a", "checked_in", "2026-12-20"), today)).toBe("today");
    expect(whenOf(stay("a", "checked_in", "2026-12-23"), today)).toBe("tomorrow");
    expect(whenOf(stay("a", "checked_in", "2026-12-24"), today)).toBe("later");
    expect(whenOf(stay("a", "checked_out", today), today)).toBe("left");
    expect(whenOf(stay("a", "no_show", today), today)).toBe("closed");
    expect(whenOf(stay("a", "confirmed", today), today)).toBe("upcoming");
    expect(whenOf(undefined, today)).toBe("left");
  });
  it("puts guests leaving today first and never treats a future booking as due", () => {
    const folios = buildFolios(source({ invoices: [invoice("future", 9000, 0), invoice("gone", 650, 0), invoice("paid", 100, 100), invoice("now", 500, 0)],
      stays: [stay("future", "confirmed", "2026-12-30"), stay("gone", "checked_out", "2026-12-20"), stay("paid", "checked_in", today), stay("now", "checked_in", today)] }), today);
    expect(folios.map(folio => folio.guest)).toEqual(["now", "gone", "future", "paid"]);
    expect(folios.map(isDue)).toEqual([true, true, false, false]);
    expect(folios.map(folioTone)).toEqual(["bad", "bad", "warn", "ok"]);
  });
  it("lists posted room nights without changing any amount", () => {
    const rows = { invoices: [invoice("a", 3000, 0)], stays: [stay("a", "checked_in", today)] };
    const [plain] = buildFolios(source(rows), today);
    const [posted] = buildFolios(source({ ...rows, nights: [{ reservation_id: "a", business_date: "2026-12-20", amount: "1500" }, { reservation_id: "a", business_date: "2026-12-19", amount: "1500" }, { reservation_id: "b", business_date: "2026-12-19", amount: "9" }] }), today);
    expect(posted.nights).toEqual([{ date: "2026-12-19", amount: 1500 }, { date: "2026-12-20", amount: 1500 }]);
    expect(posted).toEqual({ ...plain, nights: posted.nights });
  });
  it("splits the stored total into the booking, charges and corrections", () => {
    const [folio] = buildFolios(source({ invoices: [invoice("a", 1200.3, 1000)], stays: [stay("a", "checked_in", today)],
      charges: [{ id: "c", invoice_id: "I-a", description: "Laundry", amount: "480.10" }],
      adjustments: [{ id: "x", invoice_id: "I-a", transaction_type: "reversal", direction: "credit", amount: "100", reason: "Twice", source_charge_id: "c", created_at: "2026-12-22T01:00:00Z" }, { id: "y", invoice_id: "I-a", transaction_type: "adjustment", direction: "debit", amount: "20.20", reason: null, source_charge_id: null, created_at: "2026-12-22T02:00:00Z" }] }), today);
    expect(folio.booking).toBe(800);
    expect(folio.charges).toEqual([{ id: "c", name: "Laundry", amount: 480.1, removed: 100 }]);
    expect(mostFor(folio, "charge", folio.charges[0])).toBe(380.1);
    expect(folio.fixes.map(fix => fix.amount)).toEqual([-100, 20.2]);
  });
  it("shows the balance the database will store", () => {
    const [folio] = buildFolios(source({ invoices: [invoice("a", 1000, 900)], stays: [stay("a", "checked_in", today)] }), today);
    expect(balanceAfter(folio, "credit", 300)).toEqual({ due: 0, credit: 200 });
    expect(balanceAfter(folio, "add", 50.5)).toEqual({ due: 150.5, credit: 0 });
    const [over] = buildFolios(source({ invoices: [invoice("b", 1000, 1000, 250)], stays: [stay("b", "checked_in", today)] }), today);
    expect(over.paid).toBe(1250);
    expect(balanceAfter(over, "add", 300)).toEqual({ due: 50, credit: 0 });
  });
  it("offers only corrections that can be saved", () => {
    const [due] = buildFolios(source({ invoices: [invoice("a", 1000, 900)] }), today), [closed] = buildFolios(source({ invoices: [invoice("a", 0, 0, 0, "cancelled")] }), today);
    expect(fixKinds(due)).toEqual(["credit", "add", "off"]);
    expect(fixKinds(closed)).toEqual([]);
    expect(fixRequest(due, "off", 100, "Agreed", "").body).toMatchObject({ transactionType: "write_off", direction: "credit" });
    expect(fixRequest(due, "charge", 100, "Twice", "c-1").url).toBe("/api/accounting/charges/c-1/reverse");
  });
  it("reads peso amounts and refuses anything else", () => {
    expect(["1,250.50", " 480 ", "0", "-5", "1.234", "abc", ""].map(readAmount)).toEqual([1250.5, 480, null, null, null, null, null]);
  });
});
