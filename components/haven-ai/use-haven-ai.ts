"use client";

import { useEffect, useState } from "react";
import type { Read } from "@/lib/ai/hotel-figures";
import { ASK_HISTORY_TURNS, type AskTurn } from "@/lib/ai/ask";
import type { Offer } from "@/lib/ai/actions";
import { fetchPublic, readResponse } from "@/lib/client-errors";

/** One read. A failed read replaces the old data, because an old figure must not look current. */
export function useRead<T>(url: string, revision: number): { read: Read<T>; busy: boolean } {
  const [result, setResult] = useState<{ data: T | null; tried: string; revision: number }>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let data: T | null = null;
      try {
        const response = await fetchPublic(url, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (response.ok) data = body.data ?? null;
      } catch { /* shown as "Could not be checked" */ }
      if (!controller.signal.aborted) setResult({ data, tried: new Date().toISOString(), revision });
    }
    void load();
    return () => controller.abort();
  }, [url, revision]);
  return { read: result, busy: result?.revision !== revision };
}

export interface Brief { summary: string; priority_actions: { action: string; rationale: string; queue?: string }[]; warnings: string[]; prediction_explanations: { label: string; text: string }[] }

/** AI suggestions. A failed rewrite keeps the earlier ones with the time they were written. */
export function useSuggestions() {
  const [saved, setSaved] = useState<{ brief: Brief; at: string }>();
  const [problem, setProblem] = useState("");
  const [asked, setAsked] = useState(0);
  const [done, setDone] = useState(-1);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let reason = "";
      try {
        const response = await fetchPublic(`/api/ai/brief${asked ? "?refresh=1" : ""}`, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (controller.signal.aborted) return;
        if (response.ok && body.data && body.generatedAt) setSaved({ brief: body.data, at: body.generatedAt });
        // Only the limit message tells the manager something new.
        else reason = response.status === 429 && body.error ? body.error : "Try again in a few minutes.";
      } catch { reason = "Try again in a few minutes."; }
      if (!controller.signal.aborted) { setProblem(reason); setDone(asked); }
    }
    void load();
    return () => controller.abort();
  }, [asked]);
  return { saved, problem, busy: done !== asked, write: () => setAsked(n => n + 1) };
}

export interface Answer { question: string; text: string; read: string[]; failed: string[]; at: string; offer?: Offer ; /** HAVEN's own safety reply, not written by AI. */ fixed?: boolean}

/** Sends one question with the newest answers before it. Returns the answer, or a sentence that says what went wrong. */
export async function askHaven(text: string, earlier: Answer[], page?: string): Promise<Answer | string> {
  const history: AskTurn[] = earlier.flatMap(answer => [{ role: "user" as const, text: answer.question }, { role: "assistant" as const, text: answer.text }]).slice(-ASK_HISTORY_TURNS);
  try {
    const response = await fetchPublic("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text, history, page }) });
    const body = await readResponse(response);
    if (response.ok && body.data?.answer) return { question: text, text: body.data.answer, read: body.toolCalls ?? [], failed: body.failedToolCalls ?? [], at: body.readAt ?? new Date().toISOString(), offer: body.offer, fixed: body.fixed === true };
    if (response.status === 429 && body.error) return body.error;
    return body.busy ? "HAVEN AI is busy right now. Try again in about a minute." : "HAVEN AI could not answer.";
  } catch { return "HAVEN could not be reached."; }
}

/** Ask HAVEN. The question stays in the field until it has an answer. */
export function useAsk() {
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  /** Returns false when the question was not sent. */
  function ask(value: string) {
    const text = value.trim();
    if (pending) return false;
    if (text.length < 3) { setError("Write a question first."); return false; }
    setError(""); setQuestion(""); setPending(text);
    void send(text);
    return true;
  }
  async function send(text: string) {
    const result = await askHaven(text, answers);
    if (typeof result === "string") { setError(`${result} Your question is still here.`); setQuestion(typed => typed || text); }
    else setAnswers(list => [...list, result]);
    setPending("");
  }
  return { answers, question, pending, error, ask, type: (value: string) => { setQuestion(value); setError(""); } };
}
export type Ask = ReturnType<typeof useAsk>;
