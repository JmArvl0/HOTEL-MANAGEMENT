"use client";

/** Pieces the Maintenance and Housekeeping homes share: the "do this now" steps, undo and the "done" moment. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, RefreshCw, TriangleAlert, Undo2 } from "lucide-react";
import { userMessage } from "@/lib/errors";
import "./shift-kit.css";

export const UNDO_MS = 8000;
/** Reading or pointing at the note gives more time, but a finished step never waits longer than this. */
export const UNDO_LIMIT_MS = 30_000;
const SAVE_ERROR = "That step was not saved. Check the current status, then try again.";
/** Steps that still wait for the end of their undo time, and steps on their way to the server. */
const heldSteps = new Set<() => Promise<boolean>>(), sending = new Set<Promise<boolean>>();
/** Saves what is still waiting. Signing out calls this first, because the server refuses a step sent after it. False means a step was not saved. */
export async function saveHeldSteps() {
  const results = await Promise.all([...sending, ...[...heldSteps].map(send => send())]);
  return results.every(Boolean);
}
type Note = { key: number; text: string; bad?: boolean };
type Held<T> = { key: number; text: string; sent: boolean; apply: (rows: T) => T; run: () => Promise<void> };
/** A step that failed after the person had already left the page. `retry` reports again when it still fails. */
export type LostStep = { text: string; message: string; retry: () => Promise<boolean> };

/**
 * Saves the steps of a shift. Most steps are saved at once with `save`. A step that finishes work uses
 * `hold`: it shows at once, but is sent only when the undo time ends, before the next step, or when the
 * person leaves the page. So "Undo" never has to reverse anything in the database.
 * `onLost` hears about a step that failed when this page was no longer there to say so.
 */
export function useShiftSteps<T>(source: T, onLost?: (step: LostStep) => void) {
  const [held, setHeld] = useState<Held<T>[]>([]);
  const [note, setNote] = useState<Note | null>(null);
  const [moment, setMoment] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const count = useRef(0), waiting = useRef<Held<T> | null>(null), working = useRef(false);
  const shown = useRef(true), lost = useRef(onLost);
  useEffect(() => { lost.current = onLost; }, [onLost]);
  const undoable = held.find(step => !step.sent)?.key;

  const say = useCallback((text: string, done?: string, bad?: boolean) => {
    const key = ++count.current;
    setPaused(false); setNote({ key, text, bad }); setMoment(done ? { key, text: done } : null);
    return key;
  }, []);
  const failed = useCallback((text: string, run: () => Promise<void>, problem: unknown) => {
    const message = userMessage(problem, SAVE_ERROR);
    if (shown.current) { say(message, undefined, true); return; }
    const report = (reason: string) => lost.current?.({ text, message: reason, retry: async () => {
      try { await run(); return true; } catch (again) { report(userMessage(again, SAVE_ERROR)); return false; }
    } });
    report(message);
  }, [say]);
  /** Sends the step that is still waiting. False means it failed and the screen is back to what the server has. */
  const flush = useCallback(async () => {
    const step = waiting.current;
    if (!step) return true;
    waiting.current = null;
    setHeld(list => list.map(item => item.key === step.key ? { ...item, sent: true } : item));
    const sent = step.run().then(() => true, problem => { failed(step.text, step.run, problem); return false; });
    sending.add(sent);
    try { return await sent; }
    finally { sending.delete(sent); setHeld(list => list.filter(item => item.key !== step.key)); }
  }, [failed]);
  useEffect(() => { heldSteps.add(flush); return () => { heldSteps.delete(flush); }; }, [flush]);

  useEffect(() => {
    if (undoable === undefined || paused) return;
    const timer = setTimeout(() => void flush(), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undoable, paused, flush]);
  useEffect(() => {
    if (undoable === undefined) return;
    const timer = setTimeout(() => void flush(), UNDO_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [undoable, flush]);
  useEffect(() => {
    shown.current = true;
    const leave = () => { if (document.visibilityState === "hidden") void flush(); };
    const close = () => void flush();
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", close);
    return () => { document.removeEventListener("visibilitychange", leave); window.removeEventListener("pagehide", close); shown.current = false; void flush(); };
  }, [flush]);
  useEffect(() => { if (!note || note.bad || paused || undoable !== undefined) return; const timer = setTimeout(() => setNote(null), UNDO_MS); return () => clearTimeout(timer); }, [note, paused, undoable]);
  useEffect(() => { if (!moment) return; const timer = setTimeout(() => setMoment(null), 900); return () => clearTimeout(timer); }, [moment]);

  /** Runs one step at a time, so a second tap never sends it twice. */
  async function alone(text: string, work: () => Promise<void>) {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { if (await flush()) await work(); }
    catch (problem) { failed(text, work, problem); }
    finally { working.current = false; setBusy(false); }
  }
  return {
    rows: held.reduce((rows, step) => step.apply(rows), source), note, moment, busy, paused, setPaused, say, flush,
    undoable: undoable !== undefined && undoable === note?.key,
    save: (text: string, run: () => Promise<void>, done?: string) => alone(text, async () => { await run(); say(text, done); }),
    hold: (text: string, step: Pick<Held<T>, "apply" | "run">, done?: string) => alone(text, async () => {
      const next = { ...step, text, key: say(text, done), sent: false };
      waiting.current = next; setHeld(list => [...list, next]);
    }),
    undo() {
      const step = waiting.current;
      waiting.current = null; setNote(null); setMoment(null); setPaused(false);
      if (step) setHeld(list => list.filter(item => item.key !== step.key));
    },
  };
}
type Steps = Pick<ReturnType<typeof useShiftSteps<unknown>>, "note" | "undoable" | "undo" | "paused" | "setPaused">;

export function ShiftNote({ steps: { note, undoable, undo, paused, setPaused } }: { steps: Steps }) {
  return <div className="shift-undo-slot" role={note?.bad ? "alert" : "status"}>{note && <div className="shift-undo" key={note.key} data-tone={note.bad ? "bad" : undefined} data-paused={paused || undefined}
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    {note.bad ? <TriangleAlert size={18} aria-hidden /> : <Check size={18} aria-hidden />}<span>{note.text}</span>
    {undoable && <><button type="button" onClick={undo}><Undo2 size={16} aria-hidden />Undo</button><i aria-hidden="true" /></>}</div>}</div>;
}

/** Covers the card for a moment, which also stops a second tap from landing on the next job. */
export const DoneMoment = ({ moment }: { moment: Note | null }) => moment
  ? <div className="shift-done" key={moment.key} aria-hidden="true"><span><Check size={34} strokeWidth={3} /></span><b>{moment.text}</b></div> : null;

export const Stale = ({ text, retry }: { text: string; retry: () => void }) =>
  <p className="shift-stale" role="status"><span>{text}</span><button type="button" className="shift-btn" onClick={retry}><RefreshCw size={15} aria-hidden /> Try again</button></p>;

/** Keeps the keyboard on the card when the next job replaces the one just finished. */
export function useFollow(id: string) {
  const heading = useRef<HTMLHeadingElement>(null), last = useRef(id);
  useEffect(() => {
    if (last.current === id) return;
    const loaded = last.current !== ""; last.current = id;
    if (loaded && !document.querySelector("[role=dialog]")) heading.current?.focus({ preventScroll: true });
  }, [id]);
  return heading;
}

/** The current time, moved on often enough for "in 25 min" to stay true. */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), every); return () => clearInterval(timer); }, [every]);
  return now;
}

export const Panel = ({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) =>
  <section className="shift-panel" aria-label={title}><header><h2>{title}</h2>{hint && <p>{hint}</p>}</header>{children}</section>;
