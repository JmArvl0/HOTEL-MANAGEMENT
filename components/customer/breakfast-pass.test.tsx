import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup as render } from "react-dom/server";
import BreakfastPage from "@/app/(booking)/(customer)/my-reservations/[id]/breakfast/page";
import { GET } from "@/app/api/account/reservations/[id]/breakfast/[date]/route";
import { BreakfastEntry } from "./breakfast-entry";

const source = vi.hoisted(() => ({ get: vi.fn(), renderPng: vi.fn(), auth: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabase: null }));
vi.mock("@/lib/booking", () => ({}));
vi.mock("@/lib/customer-auth", () => ({ requireCustomerSession: source.auth }));
vi.mock("@/lib/authorization", () => ({ getAuthenticatedSession: source.auth }));
vi.mock("@/lib/breakfast-server", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/breakfast-server")>(), getGuestBreakfast: source.get,
}));
vi.mock("@/lib/breakfast-pass-image", () => ({ breakfastPassPng: source.renderPng }));

const first = "2099-01-15";
const second = "2099-01-16";
const snapshot = {
  offerId: "a1efbbc4-1a00-4feb-b20a-37be9772796a", mode: "included", unitMinor: 0, guests: 2, mornings: 2,
  firstDate: first, lastDate: second, venue: "The Garden", timezone: "Asia/Manila", start: "06:00", end: "10:00",
};
const row = {
  stay: { id: "s1", room_number: "401", status: "confirmed", check_out: second, checked_out_at: null },
  snapshot,
  days: [
    { service_date: first, allowance: 2, used: 2, pass_code: "spent" },
    { service_date: second, allowance: 2, used: 1, pass_code: "sample-only" },
  ],
};
const view = async (date?: string) => render(await BreakfastPage({
  params: Promise.resolve({ id: "s1" }), searchParams: Promise.resolve({ date }),
}));
const download = (date = second) => GET(new Request("https://example.test"), { params: Promise.resolve({ id: "s1", date }) });

beforeEach(() => {
  source.auth.mockResolvedValue({ user: { id: "guest-1", role: "guest" } });
  source.get.mockResolvedValue(row);
  source.renderPng.mockResolvedValue(new Uint8Array([0]));
});
afterEach(() => { vi.clearAllMocks(); });

describe("dated breakfast passes", () => {
  it("opens the next usable date, preserving the stay and selected day on return", async () => {
    const html = await view();
    expect(source.get).toHaveBeenCalledWith("guest-1", "s1");
    expect(html).toContain("1 of 2 remaining");
    expect(html).toContain("/account/stay-guide?reservation=s1&amp;date=" + second);
    expect(html).toContain("/api/account/reservations/s1/breakfast/" + second);
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("data:image/png");
    expect(html).not.toContain("Room 401");
  });
  it("honors the chosen served date without disclosing a code, download or QR", async () => {
    const html = await view(first);
    expect(html).toContain("All breakfasts served");
    expect(html).not.toMatch(/<img|<code|download=|spent/);
    expect((await download(first)).status).toBe(404);
    expect(source.renderPng).not.toHaveBeenCalled();
  });
  it("distinguishes a lookup failure from no breakfast and preserves the retry date", async () => {
    source.get.mockRejectedValueOnce(new Error("service offline"));
    expect(await view(first)).toContain("/breakfast?date=" + first);
    source.get.mockResolvedValueOnce({ ...row, snapshot: null, days: [] });
    expect(await view()).toContain("No breakfast pass");
  });
  it("keeps a preassigned room private on a downloaded pass until check-in", async () => {
    expect((await download()).status).toBe(200);
    expect(source.renderPng).toHaveBeenLastCalledWith(expect.objectContaining({ room: "Room to be assigned", code: "sample-only" }));
    source.get.mockResolvedValueOnce({ ...row, stay: { ...row.stay, status: "checked_in" } });
    expect((await download()).status).toBe(200);
    expect(source.renderPng).toHaveBeenLastCalledWith(expect.objectContaining({ room: "Room 401" }));
  });
  it("refuses cancelled stays and non-guest downloads", async () => {
    source.get.mockResolvedValue({ ...row, stay: { ...row.stay, status: "cancelled" } });
    expect(await view(second)).not.toContain("sample-only");
    expect((await download()).status).toBe(404);
    source.auth.mockResolvedValueOnce({ user: { role: "admin" } });
    expect((await download()).status).toBe(403);
    expect(source.renderPng).not.toHaveBeenCalled();
  });
  it("shows a pass shortcut only for an eligible reservation with a meal", () => {
    expect(render(<BreakfastEntry id="s1" snapshot={snapshot} status="pending" />)).not.toContain("href=");
    expect(render(<BreakfastEntry id="s1" snapshot={snapshot} status="confirmed" />)).toContain("/my-reservations/s1/breakfast");
    expect(render(<BreakfastEntry id="s1" snapshot={null} status="confirmed" />)).toBe("");
  });
});
