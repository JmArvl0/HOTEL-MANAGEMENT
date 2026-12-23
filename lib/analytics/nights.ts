/** Friday and Saturday nights behave alike, and so do the other five. */
export const isWeekendNight = (night: string) => [5, 6].includes(new Date(`${night}T00:00:00Z`).getUTCDay());

export type NightKind = "weekend" | "weekday";
export const nightKind = (night: string): NightKind => isWeekendNight(night) ? "weekend" : "weekday";

/** Nearby distances are pooled so one odd night matters less. */
export const LEAD_SPREAD = 3;

export function nearby<Value>(leads: readonly (Value | undefined)[], lead: number, spread: number): Value[] {
  return leads.slice(Math.max(0, lead - spread), lead + spread + 1).filter((value): value is Value => value !== undefined);
}
