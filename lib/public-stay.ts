"use client";

import { useSyncExternalStore } from "react";
import type { PublicStay } from "./stay-label";

// The chosen stay is kept for this browser tab, so every public page shows the same dates.

/** `edits` rises when something other than the homepage form sets the stay, so that form can start again from it. */
type Saved = { stay: PublicStay | null; edits: number };

const KEY = "haven-stay", EMPTY: Saved = { stay: null, edits: 0 };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
let saved: Saved | undefined;
const listeners = new Set<() => void>();

const valid = (value: unknown): value is PublicStay => {
  const stay = value as PublicStay | null;
  return !!stay && DAY.test(stay.checkIn) && DAY.test(stay.checkOut) && stay.checkOut > stay.checkIn && Number.isInteger(stay.guests) && stay.guests > 0;
};
function read(): Saved {
  if (saved) return saved;
  try {
    const stay: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    // Yesterday's dates cannot be booked. The page checks against hotel time again.
    if (valid(stay) && stay.checkIn >= new Date(Date.now() - 864e5).toISOString().slice(0, 10)) return saved = { stay, edits: 1 };
  } catch { /* storage is off or damaged: start without dates */ }
  return saved = EMPTY;
}
const same = (a: PublicStay | null, b: PublicStay | null) => a?.checkIn === b?.checkIn && a?.checkOut === b?.checkOut && a?.guests === b?.guests;

/** `fromForm` is the homepage form reporting what is already typed in it. */
export function savePublicStay(stay: PublicStay | null, fromForm = false) {
  const before = read();
  if ((stay && !valid(stay)) || same(before.stay, stay)) return;
  saved = { stay, edits: before.edits + (fromForm ? 0 : 1) };
  try { if (stay) sessionStorage.setItem(KEY, JSON.stringify(stay)); else sessionStorage.removeItem(KEY); } catch { /* the stay still works on this page */ }
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const usePublicStay = () => useSyncExternalStore(subscribe, read, () => EMPTY);
/** Tests share one module, so each one starts clean. */
export const resetPublicStayForTesting = () => { saved = undefined; try { sessionStorage.clear(); } catch { /* none */ } };
