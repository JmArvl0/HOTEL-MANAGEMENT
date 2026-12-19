"use client";
import { useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark" | "system";
export type Theme = "light" | "dark";
// Default is LIGHT: only a stored 'dark' paints dark. "system" stays a valid
// ThemeMode (effectiveTheme still supports it) but is never the fallback, and a
// legacy stored 'system' resolves to light — kept in sync with the anti-flicker
// inline script in app/layout.tsx.
export const THEME_KEY = "haven-dashboard-theme";

export const parseMode = (raw: unknown): ThemeMode => (raw === "light" || raw === "dark" || raw === "system" ? raw : "system");
export const effectiveTheme = (mode: ThemeMode, osDark: boolean): Theme => (mode === "system" ? (osDark ? "dark" : "light") : mode);

const osDark = () => !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
// Missing/junk storage and legacy 'system' values all resolve to the light default.
const storedMode = (): ThemeMode => { try { const mode = parseMode(window.localStorage.getItem(THEME_KEY)); return mode === "system" ? "light" : mode; } catch { return "light"; } };
const currentTheme = (): Theme => effectiveTheme(storedMode(), osDark());

let listeners: (() => void)[] = [];
const emit = () => { for (const listener of listeners) listener(); };
function subscribe(cb: () => void) {
  listeners.push(cb);
  return () => { listeners = listeners.filter((l) => l !== cb); };
}

// Only the light palette needs a class; the dark one is the base stylesheet.
const apply = (mode: ThemeMode) => document.documentElement.classList.toggle("theme-light", effectiveTheme(mode, osDark()) === "light");

// Follow the OS while the stored mode is "system".
if (typeof window !== "undefined" && window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { apply(storedMode()); emit(); });
}

type ThemeTrigger = { currentTarget?: EventTarget | null; clientX?: number; clientY?: number; timeStamp?: number };
let active: ViewTransition | undefined;
let pending: ThemeMode | undefined;
let slowCapture = false;

export function setMode(next: ThemeMode, event?: ThemeTrigger) {
  const to = effectiveTheme(next, osDark());
  const commit = () => {
    pending = undefined;
    try { window.localStorage.setItem(THEME_KEY, next); } catch { /* Storage can be unavailable. */ }
    apply(next);
    emit();
  };
  // A second activation always wins, even if the browser still owes us the
  // first snapshot callback. Never queue animations or replay a stale theme.
  if (active) {
    active.skipTransition?.();
    commit();
    return;
  }
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const start = performance.now();
  const target = event?.currentTarget;
  if (!document.startViewTransition || document.hidden || currentTheme() === to || slowCapture ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || device.connection?.saveData ||
      (device.deviceMemory ?? 8) <= 2 || navigator.hardwareConcurrency <= 2 ||
      window.innerWidth * window.innerHeight * window.devicePixelRatio ** 2 > 5_000_000 ||
      (event?.timeStamp && start - event.timeStamp > 50)) {
    commit();
    return;
  }

  const root = document.documentElement;
  const ink = document.createElement("div");
  ink.className = "theme-ink-wash";
  ink.setAttribute("aria-hidden", "true");
  const rect = target instanceof Element ? target.getBoundingClientRect() : null;
  ink.style.left = (rect ? rect.left + rect.width / 2 : event?.clientX ?? window.innerWidth / 2) + "px";
  ink.style.top = (rect ? rect.top + rect.height / 2 : event?.clientY ?? window.innerHeight / 2) + "px";
  root.dataset.themeTransition = "ink";
  pending = next;
  const cleanup = () => {
    if (pending) commit();
    active = undefined;
    ink.remove();
    delete root.dataset.themeTransition;
  };
  try {
    const transition = document.startViewTransition(() => {
      if (!pending) return;
      commit();
      document.body.append(ink);
    });
    active = transition;
    transition.ready.then(() => {
      if (performance.now() - start > 90) {
        slowCapture = true;
        transition.skipTransition();
      }
    }).catch(() => {});
    transition.updateCallbackDone.catch(() => {});
    transition.finished.then(cleanup, cleanup);
  } catch {
    cleanup();
  }
}

export function useTheme() {
  // Server/hydration snapshot is "dark" because that is what the base stylesheet paints;
  // the pre-paint script in app/layout.tsx has already added .theme-light for every
  // account without an explicit dark choice, and the store re-reads right after hydration.
  const theme = useSyncExternalStore(subscribe, currentTheme, () => "dark" as Theme);
  return { theme, setMode, toggle: (event?: Parameters<typeof setMode>[1]) => setMode((pending ? effectiveTheme(pending, osDark()) : currentTheme()) === "dark" ? "light" : "dark", event) };
}
