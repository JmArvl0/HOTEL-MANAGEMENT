"use client";

import { useCallback, useEffect, useState } from "react";
import type { Attention, AttentionItem } from "@/lib/ai/attention";
import { fetchPublic, readResponse, SAVED_EVENT } from "@/lib/client-errors";

const FRESH_MS = 60_000;
export const LATER_MS = 3 * 60 * 60_000;

/** What this person already did with an item. It never decides whether the item is finished; the record does. */
interface Memory { noticed: Record<string, string>; opened: Record<string, string>; later: Record<string, number> }
const EMPTY: Memory = { noticed: {}, opened: {}, later: {} };

function recall(key: string): Memory {
  try { return { ...EMPTY, ...JSON.parse(window.localStorage.getItem(key) ?? "{}") }; } catch { return EMPTY; }
}
function save(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* private browsing: it lasts until the page closes */ }
}

/** The list of what needs this person, read again after a save, on another page and when they come back to it. */
export function useAttention(userId: string, page: string) {
  const key = `haven-ai:${userId}`;
  const [data, setData] = useState<Attention | null>();
  const [readAt, setReadAt] = useState(0);
  const [asked, setAsked] = useState(0);
  const [memory, setMemory] = useState<Memory>(EMPTY);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let next: Attention | null = null;
      try {
        const response = await fetchPublic("/api/ai/attention", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (response.ok) next = body.data ?? null;
      } catch { /* shown as "could not be checked" */ }
      if (controller.signal.aborted) return;
      setMemory(recall(key)); setNow(Date.now()); setReadAt(Date.now()); setData(next);
    }
    void load();
    return () => controller.abort();
  }, [key, asked, page]);

  const refresh = useCallback(() => setAsked(n => n + 1), []);
  useEffect(() => {
    const back = () => { if (!document.hidden && readAt && Date.now() - readAt > FRESH_MS) refresh(); };
    window.addEventListener(SAVED_EVENT, refresh);
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener(SAVED_EVENT, refresh); window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, [readAt, refresh]);

  const remember = (change: (old: Memory) => Memory) => {
    const next = change(recall(key));
    save(key, JSON.stringify(next)); setMemory(next); setNow(Date.now());
  };
  const items = (data?.items ?? []).filter(item => !((memory.later[item.id] ?? 0) > now));
  return {
    data, items, refresh,
    hasNew: items.some(item => memory.noticed[item.id] !== item.mark),
    isOpened: (item: AttentionItem) => memory.opened[item.id] === item.mark,
    notice: () => remember(old => ({ ...old, noticed: Object.fromEntries(items.map(item => [item.id, item.mark])) })),
    open: (item: AttentionItem) => remember(old => ({ ...old, opened: { ...old.opened, [item.id]: item.mark } })),
    remindLater: (item: AttentionItem) => remember(old => ({ ...old, later: { ...old.later, [item.id]: Date.now() + LATER_MS } })),
    undoLater: (item: AttentionItem) => remember(old => { const later = { ...old.later }; delete later[item.id]; return { ...old, later }; }),
    laterUntil: (item: AttentionItem) => { const until = memory.later[item.id] ?? 0; return until > now ? until : null; },
  };
}

/** True once for each sign-in on this device. */
export function firstTimeThisLogin(userId: string, login: string): boolean {
  const key = `haven-ai-greeted:${userId}`;
  try { if (window.localStorage.getItem(key) === login) return false; } catch { /* greet again */ }
  save(key, login);
  return true;
}
