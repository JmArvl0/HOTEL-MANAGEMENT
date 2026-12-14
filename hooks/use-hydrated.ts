"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Keep the server markup until React can display browser-only values. */
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
