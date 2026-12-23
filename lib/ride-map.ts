/**
 * Ride map geometry. The map is a stored picture in HAVEN's colours, so the page
 * loads no map library and sends no guest location to a tile server.
 * Pictures and roads: OpenStreetMap contributors, OpenFreeMap (public/ride-maps).
 */
export type Point = { lat: number; lng: number };
export type RidePlate = { id: string; center: [lng: number, lat: number]; zoom: number; w: number; h: number };
export type RideMapEnds = { from: Point | null; to: Point | null };

/** Closest view first. A view is used only when it holds every point it must show. */
export const RIDE_PLATES = {
  "naia-3": { id: "naia-3", center: [121.0139, 14.5195], zoom: 15.3, w: 1100, h: 800 },
  "naia-1-2": { id: "naia-1-2", center: [121.0085, 14.5093], zoom: 15, w: 1100, h: 800 },
  hotel: { id: "hotel", center: [120.9787, 14.5826], zoom: 15.3, w: 1100, h: 800 },
  metro: { id: "metro", center: [120.9965, 14.55], zoom: 12.35, w: 1500, h: 1000 },
  compact: { id: "compact", center: [120.9965, 14.55], zoom: 11.55, w: 900, h: 700 },
} satisfies Record<string, RidePlate>;

const TERMINALS: Record<string, Point> = {
  "1": { lat: 14.50806, lng: 121.00449 }, "2": { lat: 14.50993, lng: 121.01253 }, "3": { lat: 14.51915, lng: 121.01449 },
};
/** Typical road route from each terminal to the published hotel pin. */
const ROADS: Record<string, [lng: number, lat: number][]> = {"naia-1":[[121.00449,14.50806],[121.00419,14.50847],[121.00312,14.50871],[121.00257,14.50953],[121.00251,14.50994],[121.00254,14.51044],[121.00435,14.51536],[121.00124,14.51686],[121.00111,14.51705],[121.00082,14.52418],[120.99978,14.527],[120.99977,14.52726],[120.9993,14.52735],[120.99594,14.52713],[120.99522,14.52742],[120.99371,14.52733],[120.99215,14.54063],[120.99164,14.54353],[120.98973,14.55166],[120.98832,14.55625],[120.98747,14.55885],[120.98222,14.57074],[120.98005,14.5751],[120.97741,14.5798],[120.98122,14.58188],[120.98115,14.58201],[120.98011,14.58143],[120.97969,14.5823],[120.97956,14.58229]],"naia-2":[[121.01253,14.50993],[121.01145,14.51097],[121.00996,14.51033],[121.00969,14.51027],[121.00933,14.51038],[121.0072,14.51338],[121.00647,14.51413],[121.00545,14.5148],[121.00116,14.51695],[121.00082,14.52418],[120.99978,14.527],[120.99976,14.52728],[120.99858,14.52733],[120.99594,14.52713],[120.99522,14.52742],[120.99371,14.52733],[120.99215,14.54063],[120.99164,14.54353],[120.98973,14.55166],[120.98832,14.55625],[120.98747,14.55885],[120.98222,14.57074],[120.98005,14.5751],[120.97741,14.5798],[120.98122,14.58188],[120.98115,14.58201],[120.98011,14.58143],[120.97969,14.5823],[120.97956,14.58229]],"naia-3":[[121.01449,14.51915],[121.01542,14.51825],[121.01622,14.519],[121.01655,14.51906],[121.01679,14.51899],[121.01702,14.51886],[121.01839,14.51729],[121.0188,14.51716],[121.0189,14.51731],[121.01743,14.51859],[121.01701,14.51928],[121.01234,14.52378],[121.01229,14.52411],[121.01266,14.52453],[121.01259,14.5248],[121.01173,14.52514],[121.01077,14.52651],[121.01036,14.52687],[121.00996,14.52707],[121.00226,14.52836],[121.00169,14.52831],[121.00047,14.52755],[120.99983,14.52741],[120.99594,14.52713],[120.99522,14.52742],[120.99371,14.52733],[120.99215,14.54063],[120.99164,14.54353],[120.98973,14.55166],[120.98832,14.55625],[120.98747,14.55885],[120.98222,14.57074],[120.98005,14.5751],[120.97741,14.5798],[120.98122,14.58188],[120.98115,14.58201],[120.98011,14.58143],[120.97969,14.5823],[120.97956,14.58229]]};

/** Only places we can locate for certain: a dropped pin or a named NAIA terminal. Never a guess. */
export function placeFromText(text: string): Point | null {
  const pin = /^\s*(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})\s*$/.exec(text);
  if (pin) return Math.abs(+pin[1]) <= 90 && Math.abs(+pin[2]) <= 180 ? { lat: +pin[1], lng: +pin[2] } : null;
  if (!/\b(naia|ninoy aquino|airport)\b/i.test(text)) return null;
  const terminal = /\b(?:terminal|t)\s*-?\s*([123])\b/i.exec(text);
  return terminal ? TERMINALS[terminal[1]] : null;
}

const near = (a: Point, b: Point, degrees: number) => Math.hypot(a.lat - b.lat, a.lng - b.lng) <= degrees;

/** The stored road line, or null when either end is somewhere else. We never draw a made-up road. */
export function roadBetween({ from, to }: RideMapEnds): Point[] | null {
  if (!from || !to) return null;
  for (const [terminal, line] of Object.entries(ROADS)) {
    const start = TERMINALS[terminal.slice(-1)];
    const end = { lng: line[line.length - 1][0], lat: line[line.length - 1][1] };
    const points = line.map(([lng, lat]) => ({ lat, lng }));
    if (near(from, start, 0.003) && near(to, end, 0.003)) return points;
    if (near(to, start, 0.003) && near(from, end, 0.003)) return points.reverse();
  }
  return null;
}

export function project(plate: RidePlate, point: Point): [x: number, y: number] {
  const world = 512 * 2 ** plate.zoom;
  const x = (lng: number) => (lng + 180) / 360 * world;
  const y = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * world;
  return [x(point.lng) - x(plate.center[0]) + plate.w / 2, y(point.lat) - y(plate.center[1]) + plate.h / 2];
}

const holds = (plate: RidePlate, point: Point) => {
  const [x, y] = project(plate, point);
  return x >= 24 && y >= 24 && x <= plate.w - 24 && y <= plate.h - 24;
};

export type RideFocus = "from" | "trip" | "to";
export type RideScene = { plate: RidePlate; from: Point | null; to: Point | null };

/** Which picture and pins to show, or null when no stored picture covers this ride. */
export function rideScene(ends: RideMapEnds, focus: RideFocus, phone: boolean): RideScene | null {
  const wide = phone ? RIDE_PLATES.compact : RIDE_PLATES.metro;
  const target = focus === "from" ? ends.from : focus === "to" ? ends.to : null;
  if (target) {
    const close = [RIDE_PLATES["naia-3"], RIDE_PLATES["naia-1-2"], RIDE_PLATES.hotel].find(plate => holds(plate, target));
    if (close) return { plate: close, from: focus === "from" ? target : null, to: focus === "to" ? target : null };
  }
  const from = ends.from && holds(wide, ends.from) ? ends.from : null;
  const to = ends.to && holds(wide, ends.to) ? ends.to : null;
  return from || to ? { plate: wide, from, to } : null;
}

/** Fit the points in the space the details panel leaves free, without showing past the picture's edge. */
export function placeScene(scene: RideScene, width: number, height: number, phone: boolean) {
  const { plate } = scene;
  const pad = phone ? { l: 56, r: 56, t: 56, b: 64 } : { l: 460, r: 96, t: 72, b: 56 };
  const points = [scene.from, scene.to].filter(point => point !== null).map(point => project(plate, point));
  const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = points.length > 1 ? Math.min((width - pad.l - pad.r) / Math.max(1, x1 - x0), (height - pad.t - pad.b) / Math.max(1, y1 - y0)) : 1;
  const scale = Math.max(width / plate.w, height / plate.h, Math.min(1.15, fit));
  const keep = (value: number, minimum: number) => Math.min(0, Math.max(minimum, value));
  return {
    scale,
    x: keep(pad.l + (width - pad.l - pad.r) / 2 - (x0 + x1) / 2 * scale, width - plate.w * scale),
    y: keep(pad.t + (height - pad.t - pad.b) / 2 - (y0 + y1) / 2 * scale, height - plate.h * scale),
  };
}
