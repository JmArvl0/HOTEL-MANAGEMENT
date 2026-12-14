"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

/**
 * React hook — true when the user prefers reduced motion. SSR-safe: returns
 * false on the server and during the first client render, then corrects after
 * mount (React 18 hydration-safe: never animates on the server paint).
 *
 * Under reduced motion the HAVEN contract is: no parallax, no scroll-linked
 * effects, no GSAP timelines — content is simply visible. The global CSS
 * kill-switch in app/design-tokens.css remains the safety net for CSS.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeMotion, prefersReducedMotion, () => false);
}

function subscribeMotion(notify: () => void) {
  if (!window.matchMedia) return () => {};
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** Plain check for non-React call sites; false when unavailable. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(QUERY).matches;
}
