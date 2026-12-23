"use client";

import { useEffect, useState } from "react";
import type { Read } from "@/lib/ai/hotel-figures";
import { ASK_HISTORY_TURNS, type AskTurn } from "@/lib/ai/ask";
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

export interface Answer { question: string; text: string; read: string[]; failed: string[]; at: string }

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
    const history: AskTurn[] = answers.flatMap(answer => [{ role: "user" as const, text: answer.question }, { role: "assistant" as const, text: answer.text }]).slice(-ASK_HISTORY_TURNS);
    let problem = "HAVEN AI could not answer.";
    try {
      const response = await fetchPublic("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text, history }) });
      const body = await readResponse(response);
      if (response.ok && body.data?.answer) {
        setAnswers(list => [...list, { question: text, text: body.data.answer, read: body.toolCalls ?? [], failed: body.failedToolCalls ?? [], at: body.readAt ?? new Date().toISOString() }]);
        setPending("");
        return;
      }
      if (response.status === 429 && body.error) problem = body.error;
    } catch { problem = "HAVEN could not be reached."; }
    setError(`${problem} Your question is still here.`); setQuestion(typed => typed || text); setPending("");
  }
  return { answers, question, pending, error, ask, type: (value: string) => { setQuestion(value); setError(""); } };
}
export type Ask = ReturnType<typeof useAsk>;
