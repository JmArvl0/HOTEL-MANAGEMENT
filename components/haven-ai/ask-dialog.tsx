"use client";

import { useEffect, useRef, type FormEvent, type RefObject } from "react";
import type { Answer, Ask } from "@/components/haven-ai/use-haven-ai";
import { timeOf } from "@/components/haven-ai/figure-dialog";
import AiMarkdown from "@/components/manager/ai-markdown";
import { Modal } from "@/components/ui/Modal";
import { ASK_QUESTION_MAX, ASK_RECORDS } from "@/lib/ai/ask";

export function AskForm({ id, ask, send, field }: { id: string; ask: Ask; send: (question: string) => void; field?: RefObject<HTMLInputElement | null> }) {
  function submit(event: FormEvent) { event.preventDefault(); send(ask.question); }
  return <form className="ha-ask" onSubmit={submit} noValidate><label htmlFor={id}>Ask about the hotel</label>
    <div><input ref={field} id={id} value={ask.question} maxLength={ASK_QUESTION_MAX} autoComplete="off" enterKeyHint="send" placeholder="Type a question" aria-invalid={Boolean(ask.error) || undefined} aria-describedby={ask.error ? `${id}-error` : undefined} onChange={event => ask.type(event.target.value)} />
      <button className="btn btn-accent" disabled={Boolean(ask.pending)}>{ask.pending ? "Checking" : "Ask"}</button></div>
    {ask.error && <p id={`${id}-error`} role="alert">{ask.error}</p>}</form>;
}

function Records({ answer, openFigure }: { answer: Answer; openFigure: (id: string) => void }) {
  const chip = (tool: string, failed: boolean) => {
    const record = ASK_RECORDS[tool];
    if (!record) return null;
    const name = failed ? `${record.name}: not read` : record.name, gone = failed ? "gone" : undefined;
    return record.figure ? <button key={tool} type="button" data-key={gone} onClick={() => openFigure(record.figure!)}>{name}</button> : <span key={tool} data-key={gone}>{name}</span>;
  };
  return <div className="ha-records">
    {answer.failed.length > 0 && <p className="hs-note" role="note"><strong>Some records could not be read.</strong> This answer may be missing them. Open them yourself before you decide.</p>}
    <small>{answer.read.length ? `Records used, read at ${timeOf(answer.at)}` : "No hotel records were read for this answer."}</small>
    <div>{answer.read.map(tool => chip(tool, false))}{answer.failed.map(tool => chip(tool, true))}</div></div>;
}

/** Answers and follow-up questions. The parent keeps them, so they stay after the dialog closes. */
export function AskDialog({ ask, openFigure, opener, onClose }: { ask: Ask; openFigure: (id: string) => void; opener: RefObject<HTMLElement | null>; onClose: () => void }) {
  const field = useRef<HTMLInputElement>(null), last = useRef<HTMLElement>(null);
  const { answers, pending } = ask;
  // Show the start of the newest answer, because a long answer is taller than the dialog.
  useEffect(() => { last.current?.scrollIntoView?.({ block: "start" }); }, [answers.length, pending]);
  return <Modal isOpen onClose={onClose} initialFocusRef={field} returnFocusRef={opener} title="Ask HAVEN" description="Written by AI, which cannot change anything. Verify important decisions using HAVEN records." headerVariant="plain" className="staff-task-dialog ax-dialog hs-dialog"
    footer={<AskForm id="ai-question-more" ask={ask} send={ask.ask} field={field} />}>
    <div className="hs-form hf-form ha-form ha-thread" aria-live="polite">
      {answers.map((answer, index) => <article key={index} ref={!pending && index === answers.length - 1 ? last : undefined}><h3>{answer.question}</h3><div className="ha-text"><AiMarkdown text={answer.text} /></div><Records answer={answer} openFigure={openFigure} /></article>)}
      {pending && <article ref={last}><h3>{pending}</h3><p className="ha-wait">Checking HAVEN&apos;s records</p></article>}
      {!pending && !answers.length && <p className="ha-wait">Answers appear here.</p>}
    </div></Modal>;
}
