// Times of the current hotel day, as "15:00" in the data and "3:00 PM" on screen.
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });
const clock = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });

export const hotelDay = (value: Date) => day.format(value);
/** "15:00" from "15:00:00", or null when there is no usable time. */
export const timeOf = (value: unknown) => typeof value === "string" ? value.match(/^([01]\d|2[0-3]):[0-5]\d/)?.[0] ?? null : null;
const at = (time: string, now: Date) => new Date(`${hotelDay(now)}T${time}:00+08:00`);
export const clockText = (time: string, now: Date) => clock.format(at(time, now));

/** "in 1 hr 20 min", "now" or "20 min ago". */
export function untilText(time: string, now: Date): string {
  const left = Math.round((at(time, now).getTime() - now.getTime()) / 60_000), size = Math.abs(left);
  if (!left) return "now";
  const text = size < 60 ? `${size} min` : `${Math.floor(size / 60)} hr${size % 60 ? ` ${size % 60} min` : ""}`;
  return left > 0 ? `in ${text}` : `${text} ago`;
}
/** When today's guest comes, for a room that has one. */
export function guestText(time: string | null, now: Date): string {
  if (!time) return "Guest arrives today";
  const until = untilText(time, now);
  return until.endsWith("ago") ? `Guest was expected ${clockText(time, now)}, ${until}` : `Guest arrives ${clockText(time, now)}, ${until}`;
}
