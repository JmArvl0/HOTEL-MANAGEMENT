"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { ArrowUp, Banknote, BedDouble, Bell, BellOff, Car, ClipboardCheck, Clock, KeyRound, LogOut, Package, Repeat, RotateCcw, Send, ShieldAlert, Sparkles, SprayCan, StickyNote, Tag, TrendingUp, UserCheck, Wrench, X } from "lucide-react";
import { AI_SAVED_EVENT } from "@/lib/client-errors";
import { askHaven, type Answer } from "@/components/haven-ai/use-haven-ai";
import { timeOf } from "@/components/haven-ai/figure-dialog";
import AiMarkdown from "@/components/manager/ai-markdown";
import { ASK_ANSWER_MAX, ASK_QUESTION_MAX, ASK_RECORDS } from "@/lib/ai/ask";
import type { AttentionItem, AttentionRole, Place } from "@/lib/ai/attention";
import { firstTimeThisLogin, useAttention } from "./use-attention";
import { ActionButtons, ReportCard } from "./confirm-action";
import "./ask-bar.css";

const ICONS: Record<string, React.ElementType> = {
  cash: Banknote, refunds: RotateCcw, rates: Tag, offers: Tag, approvals: ClipboardCheck, rooms: BedDouble, inspect: ClipboardCheck, requests: Bell, repairs: Wrench, cleaning: SprayCan, supplies: Package,
  replace: Repeat, checkout: LogOut, alert: ShieldAlert, arrivals: BedDouble, rides: Car, "new-rides": Car, "own-requests": Bell, balances: Banknote, drawer: Banknote, late: Clock, handover: StickyNote,
  "my-arrivals": SprayCan, "sent-back": RotateCcw, "my-requests": Bell, "free-arrivals": BedDouble, "my-rooms": SprayCan, "free-rooms": BedDouble, later: BellOff,
  "repair-arrivals": Wrench, "repair-urgent": ShieldAlert, "repair-mine": Wrench, "repair-close": ClipboardCheck, "repair-waiting": Clock, "repair-free": Wrench, service: ClipboardCheck, repeats: Repeat,
  messages: Send, recovery: UserCheck, forecast: TrendingUp, "sign-ins": KeyRound,
};
const SUGGESTIONS: Record<AttentionRole, string[]> = {
  owner: ["How is revenue this month?", "How busy is the next week?", "How accurate are the forecasts?"],
  manager: ["What should I do first?", "How much cleaning is there tomorrow?", "Which supplies will run short?"],
  front_desk: ["What should I do first?", "Which arrivals still need a room?", "How busy is the next week?"],
  housekeeping: ["Which room should I clean next?", "Which rooms have guests today?", "How much cleaning is there tomorrow?"],
  maintenance: ["Which repair should I do next?", "Which repairs affect guests today?", "Which rooms keep having the same problem?"],
  admin: ["What should I check first?", "Are all connections working?", "How many accounts need attention?"],
};
/** The login summary stays short. The rest is in the conversation. */
const SUMMARY_MAX = 5;
/** Below this header width the bar becomes an icon and the conversation fills the screen. */
const COMPACT_WIDTH = 700;

type Entry = { id: number } & ({ kind: "item"; item: AttentionItem } | { kind: "answer"; answer: Answer } | { kind: "failed"; question: string; problem: string });

const hello = () => {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return hour < 5 || hour >= 18 ? "Good evening." : hour < 12 ? "Good morning." : "Good afternoon.";
};
const heading = (count: number) => count === 1 ? "1 thing needs you today" : `${count} things need you today`;
const asTurn = ({ fact, context, next, at }: AttentionItem): Answer => ({ question: `Tell me about this: ${fact}`, text: `${fact}. ${context}. ${next}`.slice(0, ASK_ANSWER_MAX), read: [], failed: [], at });

function Todo({ items, isOpened, onPick }: { items: AttentionItem[]; isOpened: (item: AttentionItem) => boolean; onPick: (item: AttentionItem) => void }) {
  return <ul className="ab-todo">{items.map(item => {
    const Icon = ICONS[item.id] ?? Bell, opened = isOpened(item);
    return <li key={item.id}><button type="button" data-tone={item.tone} data-opened={opened || undefined} onClick={() => onPick(item)}>
      <i aria-hidden="true"><Icon size={20} /></i><span><b>{item.fact}</b><span>{item.context}</span></span><em>{item.verb}</em>
      {!opened && <span className="sr-only">New</span>}</button></li>;
  })}</ul>;
}

/** What HAVEN AI says, on the left with its mark. Buttons go under the bubble, like quick replies. */
function Says({ children, below, note, ai }: { children: ReactNode; below?: ReactNode; note?: string; ai?: boolean }) {
  return <div className="ab-says"><span className="ab-mark" aria-hidden="true"><Sparkles size={14} /></span>
    <div><div className="ab-bubble">{children}</div>{below}{(ai || note) && <small>{ai && <span className="ab-ai" title="Written by AI">AI</span>}{note}</small>}</div></div>;
}

function AskForm({ field, value, busy, placeholder, onType, onSend, className }: { field: RefObject<HTMLInputElement | null>; value: string; busy: boolean; placeholder: string; onType: (value: string) => void; onSend: () => void; className: string }) {
  function submit(event: FormEvent) { event.preventDefault(); onSend(); }
  return <form className={className} onSubmit={submit} noValidate>
    <input ref={field} value={value} maxLength={ASK_QUESTION_MAX} autoComplete="off" enterKeyHint="send" aria-label="Ask HAVEN AI" placeholder={placeholder} onChange={event => onType(event.target.value)} />
    <button type="submit" className="ab-send" aria-label="Send" disabled={busy || value.trim().length < 3}><ArrowUp size={18} aria-hidden="true" /></button></form>;
}

/**
 * HAVEN AI for one role, in the header, so it stays while the person moves between pages.
 * The list and the item details are records with fixed rules. Only a typed or suggested question uses AI.
 */
export default function AskBar({ role, userId, login, page, pageName, onOpen, onSaved }: { role: AttentionRole; userId: string; login: string; /** The page on screen. */ page: string; pageName: (place: Place) => string | undefined; onOpen: (place: Place) => void; /** After a step was confirmed here. */ onSaved?: () => void }) {
  const attention = useAttention(userId, page);
  const [open, setOpen] = useState(false), [greeting, setGreeting] = useState(false), [compact, setCompact] = useState(false);
  const [log, setLog] = useState<Entry[]>([]), [pending, setPending] = useState(""), [text, setText] = useState("");
  const root = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), opener = useRef<HTMLButtonElement>(null), last = useRef<HTMLElement>(null), talk = useRef<HTMLDivElement>(null), nextId = useRef(0);
  const { data, items, hasNew } = attention;

  // Opening another page closes everything, however it was opened: mouse, keyboard, search or the back button.
  const [shownPage, setShownPage] = useState(page), [moved, setMoved] = useState(false);
  if (page !== shownPage) { setShownPage(page); setMoved(true); setOpen(false); setGreeting(false); }

  useEffect(() => {
    const header = root.current?.parentElement;
    if (!header || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < COMPACT_WIDTH));
    watch.observe(header);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!onSaved) return;
    window.addEventListener(AI_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(AI_SAVED_EVENT, onSaved);
  }, [onSaved]);

  const waiting = items.length;
  useEffect(() => {
    if (!waiting) return;
    // A list that arrives after the person moved on must not cover the new page. The red dot still shows it.
    const timer = window.setTimeout(() => { if (firstTimeThisLogin(userId, login) && !moved) setGreeting(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [waiting, userId, login, moved]);

  useEffect(() => {
    if (!open && !greeting) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) { setOpen(false); setGreeting(false); } };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false); setGreeting(false);
      if (root.current?.contains(document.activeElement)) (opener.current ?? field.current)?.focus();
    };
    document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", escape); };
  }, [open, greeting]);

  // Show the start of the newest message, because a long answer is taller than the panel.
  // Only the conversation scrolls. scrollIntoView would move the page behind it too.
  useEffect(() => {
    const box = talk.current, newest = last.current;
    if (open && box && newest) box.scrollTop += newest.getBoundingClientRect().top - box.getBoundingClientRect().top - 24;
  }, [open, log.length, pending]);

  // The person types where the newest message is. A phone waits for a tap, so its keyboard does not cover the list.
  useLayoutEffect(() => {
    const input = field.current;
    if (!open || compact || !input) return;
    input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length);
  }, [open, compact]);

  function show() {
    if (open) return;
    setGreeting(false); setOpen(true); attention.notice(); attention.refresh();
  }
  function close() { setOpen(false); setGreeting(false); }
  const add = (entry: { kind: "item"; item: AttentionItem } | { kind: "answer"; answer: Answer } | { kind: "failed"; question: string; problem: string }) => {
    const id = nextId.current++;
    setLog(list => [...list, { ...entry, id }]);
  };
  function pick(item: AttentionItem) { show(); attention.open(item); add({ kind: "item", item }); }
  async function ask(value: string) {
    const question = value.trim();
    if (pending || question.length < 3) return;
    show(); setText(""); setPending(question);
    const earlier = log.flatMap(entry => entry.kind === "answer" ? [entry.answer] : entry.kind === "item" ? [asTurn(entry.item)] : []);
    const result = await askHaven(question, earlier);
    setPending("");
    add(typeof result === "string" ? { kind: "failed", question, problem: result } : { kind: "answer", answer: result });
  }
  function go(place: Place) { close(); onOpen(place); }
  const openButton = (place: Place | undefined, primary = false) => {
    const name = place && pageName(place);
    return place && name ? <button key={place} type="button" className={primary ? "ab-main" : undefined} onClick={() => go(place)}>Open {name}</button> : null;
  };

  function itemEntry({ item }: { item: AttentionItem }) {
    const until = attention.laterUntil(item), current = data?.items.find(entry => entry.id === item.id);
    const finished = Boolean(data) && data!.at > item.at && !current && !data!.missed.length;
    const buttons = until ? null
      : <ActionButtons actions={finished ? [] : item.actions ?? []}>{!finished && <>{openButton(item.place, !item.actions?.length)}<button type="button" onClick={() => attention.remindLater(item)}>Remind me later</button></>}</ActionButtons>;
    return <Says below={buttons} note={`${item.source}, ${timeOf(item.at)}`}><p>{item.context}.</p>
      <dl>{item.lines.map(([name, value], index) => <div key={index}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {finished ? <p role="status">Done. This is no longer on your list.</p> : <p>{item.next}</p>}
      {until && <p role="status">Hidden until {timeOf(new Date(until).toISOString())}. <button type="button" className="ab-text" onClick={() => attention.undoLater(item)}>Undo</button></p>}</Says>;
  }
  function answerEntry({ answer }: { answer: Answer }) {
    const names = answer.read.flatMap(tool => ASK_RECORDS[tool]?.name ?? []), failed = answer.failed.flatMap(tool => ASK_RECORDS[tool]?.name ?? []);
    const offer = answer.offer, places = [...new Set([...offer?.pages ?? [], ...answer.read.flatMap(tool => ASK_RECORDS[tool]?.[role] ?? [])])].slice(0, 2);
    const below = <>{offer?.report && <ReportCard report={offer.report} />}
      {(places.length > 0 || Boolean(offer?.actions.length)) && <ActionButtons actions={offer?.actions ?? []}>{places.length > 0 && places.map(place => openButton(place))}</ActionButtons>}</>;
    const offered = offer?.report || offer?.actions.length || offer?.pages.length;
    return <Says ai below={below} note={names.length ? `${names.join(", ")}, ${timeOf(answer.at)}` : offered ? undefined : "No hotel records were read for this answer."}>
      <AiMarkdown text={answer.text} />
      {failed.length > 0 && <p role="note"><b>I could not read: {failed.join(", ")}.</b> This answer may be missing them.</p>}</Says>;
  }

  const asked = new Set(log.map(entry => entry.kind === "answer" ? entry.answer.question : ""));
  // After an item, its own buttons are the next step.
  const suggestions = pending || log.at(-1)?.kind === "item" ? [] : SUGGESTIONS[role].filter(question => !asked.has(question));
  const missed = data?.missed ?? [];
  const mark = <span className="ab-mark" data-new={(hasNew && !open) || undefined}><Sparkles size={18} aria-hidden="true" /></span>;
  const label = open ? "Close HAVEN AI" : hasNew ? `Open HAVEN AI. ${heading(waiting)}` : "Open HAVEN AI";

  return <div ref={root} className="ab" data-compact={compact || undefined} data-open={open || undefined}>
    {open && <div className="ab-shade" aria-hidden="true" onPointerDown={close} />}
    <div className="ab-hang">
    {compact
      ? <button ref={opener} type="button" className="ab-icon" aria-label={label} aria-expanded={open} onClick={() => open ? close() : show()}>{open ? <X size={22} aria-hidden="true" /> : mark}</button>
      : <div className="ab-bar" onFocus={event => { if (event.target === field.current && text) show(); }} onClick={event => { if (event.target === field.current) show(); }}>
        <button ref={opener} type="button" className="ab-icon" aria-label={label} aria-expanded={open} onClick={() => open ? close() : show()}>{mark}</button>
        {open ? <p className="ab-title">HAVEN AI<button type="button" className="ab-close" aria-label="Close" onClick={close}><X size={18} aria-hidden="true" /></button></p>
          : <AskForm className="ab-form" field={field} value={text} busy={Boolean(pending)} placeholder="How can I help you?" onType={value => { setText(value); show(); }} onSend={() => void ask(text)} />}</div>}
    {greeting && !open && waiting > 0 && <section className="ab-panel ab-greeting" role="status" aria-label="HAVEN AI summary">
      <header><h2>{heading(waiting)}</h2><button type="button" className="ab-close" aria-label="Dismiss" onClick={() => setGreeting(false)}><X size={18} aria-hidden="true" /></button></header>
      <Todo items={items.slice(0, SUMMARY_MAX)} isOpened={attention.isOpened} onPick={pick} />
      {waiting > SUMMARY_MAX && <button type="button" className="ab-text" onClick={show}>See {waiting - SUMMARY_MAX} more</button>}</section>}
    {open && <section className="ab-panel ab-talk" aria-label="HAVEN AI">
      <div ref={talk} className="ab-log" aria-live="polite" tabIndex={0} role="group" aria-label="Conversation">
        <Says><p>{hello()}</p>
          <h2>{data === undefined ? "Checking what needs you" : data === null ? "Your list could not be checked" : waiting ? heading(waiting) : missed.length ? "Nothing found in the records that were read" : "Nothing needs you right now"}</h2>
          <Todo items={items} isOpened={attention.isOpened} onPick={pick} />
          {data === null && <p>HAVEN could not read the records. This does not mean all is clear. <button type="button" className="ab-text" onClick={attention.refresh}>Try again</button></p>}
          {missed.length > 0 && <p role="note"><b>Could not check: {missed.join(", ")}.</b> Open those pages yourself. <button type="button" className="ab-text" onClick={attention.refresh}>Try again</button></p>}</Says>
        {log.map((entry, index) => <article key={entry.id} ref={!pending && index === log.length - 1 ? last : undefined}>
          <p className="ab-question">{entry.kind === "item" ? `Help me with this: ${entry.item.fact}` : entry.kind === "answer" ? entry.answer.question : entry.question}</p>
          {entry.kind === "item" ? itemEntry(entry) : entry.kind === "answer" ? answerEntry(entry)
            : <Says below={<div className="ab-actions"><button type="button" disabled={Boolean(pending)} onClick={() => void ask(entry.question)}>Ask again</button></div>}><p role="alert">{entry.problem} Your list and all hotel pages still work.</p></Says>}</article>)}
        {pending && <article ref={last}><p className="ab-question">{pending}</p><Says><p className="ab-wait"><i /><i /><i /><span className="sr-only">Checking HAVEN&apos;s records</span></p></Says></article>}
        {suggestions.length > 0 && <div className="ab-suggest">{suggestions.map(question => <button key={question} type="button" onClick={() => void ask(question)}>{question}</button>)}</div>}</div>
      <div className="ab-foot"><AskForm className="ab-form" field={field} value={text} busy={Boolean(pending)} placeholder="Type a message" onType={setText} onSend={() => void ask(text)} />
        <small>AI can make mistakes. Check important decisions in HAVEN.</small></div></section>}
    </div>
  </div>;
}
