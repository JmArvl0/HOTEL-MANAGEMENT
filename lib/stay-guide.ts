import type { WebsiteContent } from "@/lib/website-content";
import { clockLabel } from "@/lib/stay-time";

export const guideSections = ["arrival", "directions", "breakfast", "facilities", "rules", "transportation", "contact"] as const;
export type GuideSection = typeof guideSections[number];
export type GuideImage = { src: string; alt: string };
export type GuideStay = {
  id: string; status: string; from: string; to: string; reference: string; room: string;
};
export type GuideMeal = {
  venue: string; start: string; end: string;
  days: { date: string; allowance: number; used: number; eligible: boolean }[];
};
export type GuideData = {
  today: string; clock: string; timeZone: string;
  checkIn: string; checkOut: string; validId: boolean; smoking: boolean; pets: boolean; due: string;
  stay: (GuideStay & { meal?: GuideMeal; mealUnavailable?: boolean }) | null;
  stays: GuideStay[];
  stayUnavailable?: boolean;
  dining: { name: string; start: string; end: string; schedule?: string; description: string } | null;
  facilities: Pick<WebsiteContent["amenities"][number], "name" | "id" | "description" | "icon">[];
  location: { name: string; address: string; notes: string | null; demo: boolean; directions: string | null } | null;
  images: Partial<Record<"arrival" | "directions" | "breakfast" | "pool" | "departure", GuideImage>>;
  demo: boolean;
  deskHours?: string;
};

export const guideTime = (value: string) => clockLabel(value).replace(":00 ", " ");

export function guideDates(stay: GuideStay | null, today: string) {
  if (!stay) return [];
  const first = Date.parse(stay.from < today ? today : stay.from);
  const last = Date.parse(stay.to);
  const dates: string[] = [];
  for (let day = first; day <= last; day += 86_400_000) dates.push(new Date(day).toISOString().slice(0, 10));
  return dates;
}

// The daily record, not the hotel's published menu, determines availability.
export function guideBreakfast({ stay, dining, today, clock }: GuideData, date: string) {
  const meal = stay?.meal;
  const day = meal?.days.find(item => item.date === date);
  const hours = day && meal ? meal : dining;
  if (!hours) return null;
  const remaining = day ? Math.max(0, day.allowance - day.used) : 0;
  const ended = date < today || (date === today && clock >= hours.end);
  const pass = Boolean(day?.eligible && remaining > 0 && !ended);
  const serving = pass && date === today && clock >= hours.start;
  return {
    day, pass, serving, ended, remaining, venue: day && meal ? meal.venue : dining?.name,
    start: guideTime(hours.start), end: guideTime(hours.end),
    label: guideTime(hours.start) + " – " + guideTime(hours.end),
  };
}
