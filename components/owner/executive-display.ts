const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const shortMoney = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "UTC" });

export const pesos = (value: number | null | undefined, exact = false) =>
  value == null ? "No data" : (exact ? money : shortMoney).format(value);
export const shortDate = (iso: string) => day.format(new Date(iso));
export const hotelDate = (iso: string) => fullDay.format(new Date(iso));
export const localTime = (stamp: string | number, zone: string) =>
  new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(stamp));
export const signed = (value: number) => (value > 0 ? "+" : "") + value;
export const points = (now: number, then: number) => Math.round((now - then) * 10) / 10;
export const difference = (now: number | null, then: number | null, percent = false) => {
  if (now == null || then == null) return "No comparison";
  if (percent) return signed(points(now, then)) + " pp";
  const delta = Math.round((now - then) * 100) / 100;
  return (delta > 0 ? "+" : "") + pesos(delta);
};
