/** The weekday bitmask shared by rate plans and stay rules: bit 0 = Monday ... bit 6 = Sunday. */
export const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const EVERY_DAY = 127;

/** Days-of-week bitmask from the human labels (["Fri","Sat"] → 48). */
export const daysBitmask = (labels: readonly string[]) =>
  labels.reduce((mask, label) => mask | (1 << DAY_LABELS.indexOf(label as (typeof DAY_LABELS)[number])), 0);

export const daysLabel = (bitmask: number) => {
  const days = DAY_LABELS.filter((_, bit) => (bitmask & (1 << bit)) !== 0);
  if (days.length === 7) return "Every day";
  if (bitmask === 0b0011111) return "Weekdays"; // Mon–Fri (bits 0–4)
  if (bitmask === 0b1100000) return "Weekends"; // Sat + Sun (bits 5–6)
  return days.length === 0 ? "No days" : days.join(", ");
};

export const isoDayBit = (isoDate: string) => {
  const dow = new Date(`${isoDate}T00:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
  return 1 << (dow === 0 ? 7 : dow) - 1; // ISO Mon=1..Sun=7 → bit 0..6
};

/** True when at least one date in the range falls on a chosen weekday. */
export function daysFallInRange(start: string, end: string, bitmask: number) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const length = Math.min(7, Math.round((Date.parse(`${end}T00:00:00Z`) - from) / 86400000) + 1);
  return Array.from({ length: Math.max(0, length) }, (_, day) => new Date(from + day * 86400000).toISOString().slice(0, 10))
    .some(date => (bitmask & isoDayBit(date)) !== 0);
}
