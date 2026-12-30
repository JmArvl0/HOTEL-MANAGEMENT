/** Short local guide the concierge may use. No outside service is called. */
export const GUEST_PLACES = [
  { name: "Greenbelt and Glorietta", what: "Shops and restaurants", far: "10 min walk" },
  { name: "Ayala Museum", what: "Art and history", far: "Nearby" },
  { name: "Legazpi Sunday Market", what: "Food stalls and crafts", far: "Sundays" },
];

export type ConciergeService = { value: string; label: string };
export type ConciergeRequest = { id: string; version: number; type: string | null; text: string; status: string; canWithdraw: boolean; at: string; requestedCheckOut?: string };
/** Everything the guest concierge shows before anyone asks the AI. */
export type ConciergeDesk = {
  name: string | null;
  today: string;
  timeZone: string;
  images?: Partial<Record<"breakfast" | "facilities" | "arrival", string>>;
  facilities?: string[];
  stay: { id: string; reference?: string; room: string | null; type: string | null; status: string; checkIn: string; checkOut: string; checkInTime: string; checkOutTime: string; night: number; nights: number; ready: boolean } | null;
  breakfast: { hours: string; venue: string; guests: number; href: string; date?: string; remaining?: number } | null;
  services: ConciergeService[];
  requests: ConciergeRequest[];
  contact: { phone: string; email: string; hours: string; demo: boolean } | null;
};
