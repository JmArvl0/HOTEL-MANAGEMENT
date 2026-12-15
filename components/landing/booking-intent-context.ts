"use client";

import { createContext } from "react";

export type BookingIntent = { checkIn: string; checkOut: string; guests: number };

export const BookingIntentContext = createContext<{
  intent: BookingIntent | null;
  setIntent: (intent: BookingIntent) => void;
  maxGuests: number;
  timeZone: string;
}>({
  intent: null,
  setIntent: () => {},
  maxGuests: 8,
  timeZone: "Asia/Manila",
});
