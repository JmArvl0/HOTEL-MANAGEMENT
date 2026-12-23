import { describe, expect, it } from "vitest";
import { buildFigures, chooseLead, type Forecasts, type Overview, type Read } from "./hotel-figures";

const at = "2026-12-23T01:41:00Z", tried = "2026-12-23T01:42:00Z";
type Work = NonNullable<Overview["work"]["data"]>;
const work = (change: Partial<Work> = {}): Work => ({ housekeeping: 8, maintenance: 7, requests: 6, requestItems: 9, trips: 0, freshness: { housekeeping: at, maintenance: at, requests: at, transport: at }, overdueHousekeeping: 0, overdueRequests: 2, criticalMaintenance: 1, ...change });
const quiet = work({ overdueRequests: 0, criticalMaintenance: 0 });
const overview = (data: Work = work(), approvals: number | null = 2): Read<Overview> => ({ tried, data: { today: "2026-12-23", work: { data, at }, approvals: approvals === null ? { data: null, at: null } : { data: approvals, at },
  board: { at, data: { occupied: 18, serviceable: 32, ready: 9, dirty: 5, blocked: 4, toInspect: 0, arrivalTotal: 7, departureTotal: 6, arrivalRemaining: 3, departureRemaining: 2, arrivals: [], departures: [], arrivalsNotReady: 0, arrivalsNoRoom: 0, firstNotReady: null } } } });
type Item = Forecasts["inventory"]["items"][number];
const item = (name: string, projectedShortage: number | null) => ({ itemId: name, name, unit: "pieces", currentStock: 24, predictedConsumption: projectedShortage === null ? null : 24 + projectedShortage, projectedShortage, belowReorderPoint: false }) as Item;
const forecasts = (items: Item[] = [item("Bath towels", 14), item("Slippers", null)], day: object = { predictedOccupied: 23, predictedOccupancyPct: 64 }, views = ["occupancy", "housekeeping", "inventory"]) => ({ tried, data: { generatedAt: at, views, inventory: { items },
  occupancy: { today: "2026-12-23", days: [{ date: "2026-12-24", totalRooms: 36, serviceableRooms: 32, overbookedRooms: 0, knownOccupied: 21, knownOccupancyPct: 58, dataQuality: "medium", basisObservations: 16, ...day }] },
  housekeeping: { days: [{ date: "2026-12-24", checkoutCleans: 5, stayoverServices: 14, inspections: 5 }] } } }) as Read<Forecasts>;
const get = (figures: ReturnType<typeof buildFigures>, id: string) => figures.find(figure => figure.id === id)!;
const reading = (figures: ReturnType<typeof buildFigures>, id: string) => { const figure = get(figures, id); if (figure.state !== "read") throw new Error(`${id} is ${figure.state}`); return figure.reading; };

describe("figures", () => {
  it("reads each figure from the overview or the forecast, with its time", () => {
    const figures = buildFigures(overview(), forecasts());
    expect(figures.map(({ id, when }) => `${when}:${id}`)).toEqual(["now:requests", "now:repairs", "now:cleaning", "now:ready", "now:approvals", "today:arrivals", "today:departures", "today:rides", "tomorrow:booked", "tomorrow:expected", "tomorrow:cleans", "soon:supplies"]);
    expect(figures.map(({ id }) => reading(figures, id).value)).toEqual([6, 7, 8, 9, 2, 3, 2, 0, 21, 23, 5, 1]);
    expect(figures.every(({ id }) => reading(figures, id).at === at)).toBe(true);
    expect(figures.filter(figure => figure.forecast).map(({ id }) => id)).toEqual(["expected", "cleans", "supplies"]);
    expect(reading(figures, "supplies")).toMatchObject({ say: "Bath towels, short by 14", basis: expect.stringContaining("1 supply has no usage history and is not in this count.") });
  });

  it("keeps a failed count apart from a real zero", () => {
    const figures = buildFigures(overview(work({ requests: null, overdueRequests: null, freshness: { housekeeping: at, maintenance: at, requests: null, transport: at } })), forecasts());
    expect(get(figures, "requests")).toMatchObject({ state: "failed", tried });
    expect(reading(figures, "rides")).toMatchObject({ value: 0, say: "None left", tone: "ok" });
    expect(figures.filter(figure => figure.state === "failed")).toHaveLength(1);
  });

  it("marks only its own figures when one read fails or is still running", () => {
    const failed = buildFigures(overview(), { data: null, tried });
    expect(failed.filter(figure => figure.state === "failed").map(({ id }) => id)).toEqual(["booked", "expected", "cleans", "supplies"]);
    expect(buildFigures(undefined, forecasts()).filter(figure => figure.state === "loading")).toHaveLength(8);
  });

  it("does not turn a hidden forecast section or missing history into a number", () => {
    const hidden = buildFigures(overview(), forecasts(undefined, undefined, ["housekeeping"]));
    expect([get(hidden, "booked").state, get(hidden, "supplies").state, get(hidden, "cleans").state]).toEqual(["failed", "failed", "read"]);
    const thin = buildFigures(overview(), forecasts([item("Soap", null)], { predictedOccupied: undefined, basisObservations: 3 }));
    expect(reading(thin, "expected")).toMatchObject({ value: null, say: "No forecast yet" });
    expect(reading(thin, "supplies")).toMatchObject({ value: null, say: "No forecast yet" });
  });
});

describe("lead", () => {
  const lead = (a: Read<Overview>, b: Read<Forecasts>) => chooseLead(buildFigures(a, b));
  it("follows the fixed order", () => {
    expect(lead(overview(), forecasts())).toMatchObject({ kind: "act", headline: "2 guest requests are past due", count: 2 });
    expect(lead(overview(work({ overdueRequests: 0 })), forecasts())).toMatchObject({ headline: "1 urgent repair is open" });
    expect(lead(overview({ ...quiet, overdueHousekeeping: 3 }), forecasts())).toMatchObject({ headline: "3 cleaning tasks are late" });
    expect(lead(overview(quiet), forecasts())).toMatchObject({ headline: "2 approvals are waiting for you" });
    expect(lead(overview(quiet, 0), forecasts())).toMatchObject({ headline: "Bath towels may run out in the next 3 nights" });
  });
  it("says all is clear only when every check was read", () => {
    expect(lead(overview(quiet, 0), forecasts([item("Soap", 0)]))).toMatchObject({ kind: "clear" });
    expect(lead(overview(quiet, null), forecasts([item("Soap", 0)]))).toEqual({ kind: "unsure", missed: ["Approvals"], all: false });
    expect(lead({ data: null, tried }, { data: null, tried })).toMatchObject({ kind: "unsure", all: true });
  });
  it("names a failed check beside the lead and waits for a more important one", () => {
    expect(lead(overview(work({ requests: null, overdueRequests: null })), forecasts())).toMatchObject({ kind: "act", headline: "1 urgent repair is open", missed: ["Guest requests"] });
    expect(lead(undefined, forecasts())).toEqual({ kind: "loading" });
  });
});
