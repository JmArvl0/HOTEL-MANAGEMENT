import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rows: vi.fn(), records: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/lib/read-all-rows", () => ({ readAllRows: mocks.rows }));
vi.mock("./backtest-data", () => ({ loadBookingRecords: mocks.records }));

import { listHotelEvents, loadEventPickup, readHotelEvents } from "./events-data";

const row = (start_date: string, confirmed = true) => ({ id: start_date, name: "Holiday", event_type: "national_holiday", start_date, end_date: start_date, confirmed, note: null });
beforeEach(() => { vi.resetAllMocks(); mocks.records.mockResolvedValue({ reservations: [], records: [] }); });

describe("loading holidays", () => {
  it("lists them by date", async () => {
    mocks.rows.mockResolvedValue([row("2027-01-01"), row("2026-12-25")]);
    expect((await listHotelEvents()).map(event => event.startDate)).toEqual(["2026-12-25", "2027-01-01"]);
  });

  it("keeps the forecast working when the list can't be read", async () => {
    mocks.rows.mockRejectedValue(new Error("missing table"));
    expect(await readHotelEvents()).toEqual({ events: [], unavailable: true });
    expect(await loadEventPickup("2026-12-13")).toEqual({});
  });

  it("reads booking history only when an official date is in the coming week", async () => {
    mocks.rows.mockResolvedValue([row("2026-12-25"), row("2026-12-16", false)]);
    expect(await loadEventPickup("2026-12-13")).toEqual({});
    expect(mocks.records).not.toHaveBeenCalled();
    mocks.rows.mockResolvedValue([row("2026-12-16")]);
    expect(await loadEventPickup("2026-12-13")).toEqual({});
    expect(mocks.records).toHaveBeenCalledTimes(1);
  });
});
