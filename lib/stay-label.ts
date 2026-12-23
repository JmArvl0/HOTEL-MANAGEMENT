/** Dates and party size a visitor chose. */
export type PublicStay = { checkIn: string; checkOut: string; guests: number };

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
export const nightsOf = (stay: Pick<PublicStay, "checkIn" | "checkOut">) => Math.round((Date.parse(stay.checkOut) - Date.parse(stay.checkIn)) / 864e5);
const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const dayLabel = (date: string) => short.format(Date.parse(date));
/** "Dec 28 to 30", or "Dec 30 to Jan 2" across months. */
export const rangeLabel = ({ checkIn, checkOut }: Pick<PublicStay, "checkIn" | "checkOut">) =>
  `${dayLabel(checkIn)} to ${checkIn.slice(0, 7) === checkOut.slice(0, 7) ? Number(checkOut.slice(8)) : dayLabel(checkOut)}`;
export const stayQuery = (stay: PublicStay) => new URLSearchParams({ checkIn: stay.checkIn, checkOut: stay.checkOut, guests: String(stay.guests) }).toString();
