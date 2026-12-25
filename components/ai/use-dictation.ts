"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The part of the browser's speech recognition that is used here. TypeScript has no types for it. */
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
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
  "no-speech": "I did not hear anything. Tap the mic and try again.",
  "network": "Speech needs the internet. Check your connection, or type instead.",
  "language-not-supported": "This browser cannot listen in this language. Choose the other one, or type instead.",
};
const OTHER_PROBLEM = "I could not hear that. Tap the mic and try again, or type instead.";

const recognizer = () => { const speech = window as unknown as Speech; return speech.SpeechRecognition ?? speech.webkitSpeechRecognition; };
const never = () => () => {};
function savedLanguage(): SpeechLanguage {
  try { return localStorage.getItem(LANGUAGE_KEY) === "en-PH" ? "en-PH" : "fil-PH"; } catch { return "fil-PH"; }
}

/**
 * Speech to text by the browser itself: no key, no cost, and no Gemini call. The browser may send the sound to its
 * maker (Google or Apple) to turn it into words. HAVEN gets only the words. They go in the text box and are never sent from here.
 */
export function useDictation(onText: (text: string) => void) {
  const supported = useSyncExternalStore(never, () => Boolean(recognizer()), () => false);
  const [listening, setListening] = useState(false), [problem, setProblem] = useState(""), [language, setLanguage] = useState<SpeechLanguage>("fil-PH");
  const current = useRef<Recognition>(null);

  /** Ends at once. Words that arrive later are ignored, so they cannot fill a box that was just sent. */
  function cancel() {
    const running = current.current;
    current.current = null;
    running?.abort();
    setListening(false);
  }
  function start(before: string, spoken: SpeechLanguage = savedLanguage()) {
    const Recognizer = recognizer();
    if (!Recognizer) return;
    cancel(); setProblem(""); setLanguage(spoken);
    const session = new Recognizer(), typed = before.trim();
    const mine = () => current.current === session;
    let answered = false;
    session.lang = spoken; session.interimResults = true; session.continuous = false;
    session.onresult = ({ results }) => {
      answered = true;
      if (mine()) onText([typed, Array.from(results, result => result[0].transcript.trim()).join(" ")].filter(Boolean).join(" "));
    };
    session.onerror = ({ error }) => { answered = true; if (mine() && error !== "aborted") setProblem(PROBLEMS[error] ?? OTHER_PROBLEM); };
    // Some browsers end without words and without an error.
    session.onend = () => { if (mine()) { cancel(); if (!answered) setProblem(PROBLEMS["no-speech"]); } };
    current.current = session;
    try { session.start(); setListening(true); } catch { current.current = null; setProblem(OTHER_PROBLEM); }
  }
  function choose(spoken: SpeechLanguage, before: string) {
    try { localStorage.setItem(LANGUAGE_KEY, spoken); } catch { /* the choice then lasts until the next start */ }
    start(before, spoken);
  }
  useEffect(() => () => { current.current?.abort(); current.current = null; }, []);

  return { supported, listening, problem, language, start, choose, cancel, /** Keeps the last words. */ stop: () => current.current?.stop() };
}
