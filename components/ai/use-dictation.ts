"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The part of the browser's speech recognition that is used here. TypeScript has no types for it. */
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type Speech = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export const SPEECH_LANGUAGES = [["fil-PH", "Tagalog"], ["en-PH", "English"]] as const;
export type SpeechLanguage = (typeof SPEECH_LANGUAGES)[number][0];
const LANGUAGE_KEY = "haven-ai:speech";

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser, then tap the mic again.",
  "service-not-allowed": "Speech is turned off on this device. Turn on dictation in its settings, or type instead.",
  "audio-capture": "No microphone was found. Connect one, or type instead.",
  "network": "Speech needs the internet. Check your connection, or type instead.",
  "language-not-supported": "This browser cannot listen in this language. Choose the other one, or type instead.",
};
const OTHER_PROBLEM = "I could not hear that. Tap the mic and try again, or type instead.";

const HEARD_NOTHING = "I stopped listening because I heard nothing for 2 minutes. Tap the mic to go on.";
/** A mic that somebody forgot must not stay on at the desk. */
const SILENCE_MS = 120_000;
/** The browser gives its last words soon after a stop. Do not wait longer. */
const LAST_WORDS_MS = 1_500;
/** A session that ends this fast did not really listen. After a few of them, trying again does not help. */
const TOO_SHORT_MS = 500, MAX_SHORT = 3;

const recognizer = () => { const speech = window as unknown as Speech; return speech.SpeechRecognition ?? speech.webkitSpeechRecognition; };
const never = () => () => {};
function savedLanguage(): SpeechLanguage {
  try { return localStorage.getItem(LANGUAGE_KEY) === "en-PH" ? "en-PH" : "fil-PH"; } catch { return "fil-PH"; }
}

const joined = (...parts: string[]) => parts.map(part => part.trim()).filter(Boolean).join(" ");

/**
 * Speech to text by the browser itself: no key, no cost, and no Gemini call. The browser may send the sound to its
 * maker (Google or Apple) to turn it into words. HAVEN gets only the words. They go in the text box and are never sent from here.
 * It listens until the person stops it. Browsers end a session after a pause, so a new one then starts by itself.
 */
export function useDictation(onText: (text: string) => void, maxLength: number) {
  const supported = useSyncExternalStore(never, () => Boolean(recognizer()), () => false);
  const [listening, setListening] = useState(false), [problem, setProblem] = useState(""), [language, setLanguage] = useState<SpeechLanguage>("fil-PH");
  /** The newest words, which the browser may still change. */
  const [guess, setGuess] = useState("");
  const current = useRef<{ session: Recognition | null; stopping: boolean; timer: number }>(null);

  /** Ends at once. Words that arrive later are ignored, so they cannot fill a box that was just sent. */
  function cancel(why = "") {
    const run = current.current;
    current.current = null;
    if (run) { window.clearTimeout(run.timer); run.session?.abort(); }
    setListening(false); setGuess(""); setProblem(why);
  }
  function start(before: string, spoken: SpeechLanguage = savedLanguage()) {
    const Recognizer = recognizer();
    if (!Recognizer) return;
    cancel(); setLanguage(spoken); setListening(true);
    const run: NonNullable<typeof current.current> = { session: null, stopping: false, timer: 0 };
    const mine = () => current.current === run;
    const waitForWords = () => { window.clearTimeout(run.timer); run.timer = window.setTimeout(() => { if (mine()) cancel(HEARD_NOTHING); }, SILENCE_MS); };
    let kept = before.trim(), short = 0;
    current.current = run;
    const listen = () => {
      const session = new Recognizer(), began = Date.now();
      let heard = "";
      session.lang = spoken; session.interimResults = true;
      // Chrome on Android repeats earlier words in a long session, so there each pause ends one.
      session.continuous = !/Android/i.test(navigator.userAgent);
      session.onresult = ({ results }) => {
        if (!mine() || run.session !== session) return;
        const parts = Array.from(results), words = (final: boolean) => joined(...parts.filter(part => part.isFinal === final).map(part => part[0].transcript));
        heard = joined(words(true), words(false));
        if (!run.stopping) waitForWords();
        const text = joined(kept, heard);
        setGuess(words(false)); onText(text.slice(0, maxLength));
        if (text.length >= maxLength) stop();
      };
      session.onerror = ({ error }) => { if (mine() && error !== "aborted" && error !== "no-speech") cancel(PROBLEMS[error] ?? OTHER_PROBLEM); };
      session.onend = () => {
        if (!mine() || run.session !== session) return;
        kept = joined(kept, heard); setGuess("");
        short = heard || Date.now() - began >= TOO_SHORT_MS ? 0 : short + 1;
        if (run.stopping) cancel(); else if (short >= MAX_SHORT) cancel(OTHER_PROBLEM); else listen();
      };
      run.session = session;
      try { session.start(); } catch { cancel(OTHER_PROBLEM); }
    };
    waitForWords(); listen();
  }
  /** The person is done. The last words may still come in. */
  function stop() {
    const run = current.current;
    if (!run || run.stopping) return;
    run.stopping = true;
    window.clearTimeout(run.timer);
    run.timer = window.setTimeout(() => { if (current.current === run) cancel(); }, LAST_WORDS_MS);
    run.session?.stop();
  }
  function choose(spoken: SpeechLanguage, before: string) {
    try { localStorage.setItem(LANGUAGE_KEY, spoken); } catch { /* the choice then lasts until the next start */ }
    start(before, spoken);
  }
  useEffect(() => () => { const run = current.current; current.current = null; if (run) { window.clearTimeout(run.timer); run.session?.abort(); } }, []);

  return { supported, listening, guess, problem, language, start, choose, stop, cancel };
}
