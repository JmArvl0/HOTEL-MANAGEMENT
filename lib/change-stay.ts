import { isCalendarDate } from "./input-validation";

export type ChangeStay = {
  checkIn?: string | null;
  checkOut?: string | null;
  roomType?: string | null;
  photo?: string;
  illustrativePhoto?: boolean;
  nightlyRates?: ChangeRate[];
};
export type ChangeRate = { date: string; rate: number };

export const changeText = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;
export function changeAmount(v: unknown) {
  return (typeof v === "number" || changeText(v)) && Number.isFinite(Number(v)) ? Number(v) : null;
}

/** Only explicitly recorded prices. Neither the stay total nor a live rate can stand in for a quoted night. */
export function changeRates(raw: unknown): ChangeRate[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(entry => {
    const date = changeText(entry?.date), rate = changeAmount(entry?.rate);
    return date && isCalendarDate(date) && rate !== null && rate >= 0 ? [{ date, rate }] : [];
  });
}

export function originalStay(row: Record<string, unknown>): ChangeStay | undefined {
  const checkIn = changeText(row.original_check_in), checkOut = changeText(row.original_check_out);
  const roomType = changeText(row.original_room_type);
  return checkIn || checkOut || roomType ? { checkIn, checkOut, roomType } : undefined;
}
