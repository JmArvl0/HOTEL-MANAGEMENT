"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { ArrowUp, ChartColumn, Check, ChevronRight, ClipboardList, History, ListChecks, Mic, Sparkles, Square, X } from "lucide-react";
import { AI_SAVED_EVENT } from "@/lib/client-errors";
import { askHaven, type Answer } from "@/components/haven-ai/use-haven-ai";
import { timeOf } from "@/components/haven-ai/figure-dialog";
import AiMarkdown from "@/components/manager/ai-markdown";
import { ASK_ANSWER_MAX, ASK_EVENT, ASK_QUESTION_MAX, ASK_RECORDS, followUps } from "@/lib/ai/ask";
import { readBooking } from "@/lib/ai/booking-words";
import { isEmergency } from "@/lib/ai/emergency";
import { hotelTodayKey } from "@/lib/notification-display";
import type { Attention, AttentionItem, AttentionRole, Place } from "@/lib/ai/attention";
import { firstTimeThisLogin, useAttention } from "./use-attention";
import { SPEECH_LANGUAGES, useDictation } from "./use-dictation";
import { ActionButtons, ReportCard } from "./confirm-action";
import { BookingCard, newBooking, type BookingState } from "./booking-card";
import { GraphCard } from "./graph-card";
import { StayCard, type OpenStay } from "./stay-card";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { roleName } from "@/lib/access";
import { Pulse, TaskGuide, WorkIcon } from "./ask-bar-views";
import "./ask-bar.css";

const views = { Brief: ClipboardList, Guide: ListChecks, Pulse: ChartColumn } as const;
type View = keyof typeof views;

const SUGGESTIONS: Record<AttentionRole, string[]> = {
  owner: ["What is the plan for this week?", "How is revenue this month?", "How accurate are the forecasts?"],
  manager: ["What should I do first?", "What is the plan for this week?", "Which supplies will run short?"],
  front_desk: ["What should I do first?", "Book a guest", "What happened in the last 12 hours?", "Which arrivals still need a room?"],
  housekeeping: ["Which room should I clean next?", "What happened in the last 12 hours?", "What is the plan for this week?"],
  maintenance: ["Which repair should I do next?", "What happened in the last 12 hours?", "Which rooms keep having the same problem?"],
  admin: ["What should I check first?", "Are all connections working?", "How many accounts need attention?"],
};
/** The first message stays short. "See more" shows the rest. */
const FIRST_ITEMS = 3;
/** Suggested questions under the newest message. */
const MAX_SUGGESTIONS = 2;
/** Below this header width the bar becomes an icon and the conversation fills the screen. */
const COMPACT_WIDTH = 700;

/** The header has a one-line field. The conversation has a box that grows. */
type Field = HTMLInputElement | HTMLTextAreaElement;
type Entry = { id: number } & ({ kind: "item"; item: AttentionItem } | { kind: "answer"; answer: Answer; /** What came of the card for a guest's stay. Empty when it was cancelled. */ outcome?: string } | { kind: "failed"; question: string; problem: string } | { kind: "booking"; question: string; state: BookingState } | { kind: "note"; question: string; text: string });
type NewEntry = Entry extends infer One ? One extends Entry ? Omit<One, "id"> : never : never;
const DESK_BOOKS = "Only Front Desk can make a booking. Please ask them to book this guest.";

const heading = (count: number) => count === 1 ? "1 thing needs you today" : `${count} things need you today`;
const asTurn = ({ fact, context, next, at }: AttentionItem): Answer => ({ question: `Tell me about this: ${fact}`, text: `${fact}. ${context}. ${next}`.slice(0, ASK_ANSWER_MAX), read: [], failed: [], at });

/** Keep every reply, its source and the corresponding actions in a single card. */
function Says({ children, below, note, ai }: { children: ReactNode; below?: ReactNode; note?: string; ai?: boolean }) {
  return <div className="ab-says">
    <div><div className="ab-bubble">{children}</div>{below}{(ai || note) && <small>{ai && <span className="ab-ai" title="Written by AI">AI</span>}{note}</small>}</div></div>;
}

/** The first message: what needs the person, most urgent first. It is fixed text with live records, so it is instant and exact. */
function FirstMessage({ data, items, all, isOpened, onPick, onMore, onRetry, activity }: { data: Attention | null | undefined; items: AttentionItem[]; all: boolean; isOpened: (item: AttentionItem) => boolean; onPick: (item: AttentionItem) => void; onMore: () => void; onRetry: () => void; activity?: ReturnType<typeof useAttention> }) {
  const missed = data?.missed ?? [], shown = all ? items : items.slice(0, FIRST_ITEMS), rest = items.length - shown.length;
  const list = items.length > 0 && <ul className="ab-list">{shown.map((item, index) => {
    const opened = isOpened(item);
    const lead = index === 0 && !activity;
    return <li key={item.id}><button type="button" className={lead ? "ab-lead" : "ab-row"} data-tone={item.tone} data-opened={opened || undefined} onClick={() => onPick(item)}>
      <WorkIcon item={item} large={lead} />
      <span className="ab-copy"><b>{item.fact}</b><span>{activity && (opened ? "Opened · " : "New · ")}{item.context}</span>{!activity && !opened && <span className="sr-only"> (new)</span>}</span>
      <em>{item.verb}<ChevronRight size={16} aria-hidden="true" /></em></button></li>;
  })}{rest > 0 && <li><button type="button" className="ab-more" onClick={onMore}>See {rest} more</button></li>}</ul>;
  const retry = <button type="button" className="ab-text" onClick={onRetry}>Try again</button>;
  return <div className="ab-brief">
    <div className="ab-meta"><span>{activity ? "Shift activity" : "Shift brief"}</span>{data && <small>{timeOf(data.at)}</small>}</div>
    <h2>{data === undefined ? "Checking what needs you" : data === null ? "Your list could not be checked" : items.length ? heading(items.length) : missed.length ? "Nothing found in the records that were read" : "Nothing needs you right now"}</h2>
    {data === null && <p>HAVEN could not read the records. This does not mean all is clear. {retry}</p>}
    {missed.length > 0 && <p role="note"><b>Could not check: {missed.join(", ")}.</b> {retry}</p>}
    {list}
    {activity && data?.items.map(item => {
      const until = activity.laterUntil(item);
      return until && <div className="ab-reminder" key={item.id}>
        <div><b>{item.fact}</b><small>Hidden until {timeOf(new Date(until).toISOString())}</small></div>
        <button type="button" className="ab-text" aria-label={"Restore " + item.fact} onClick={() => activity.undoLater(item)}>Restore</button>
      </div>;
    })}
  </div>;
}

function AskForm({ field, value, busy, placeholder, onType, onSend, className }: { field: RefObject<Field | null>; value: string; busy: boolean; placeholder: string; onType: (value: string) => void; onSend: () => void; className: string }) {
  function submit(event: FormEvent) { event.preventDefault(); onSend(); }
  return <form className={className} onSubmit={submit} noValidate>
    <input ref={field as RefObject<HTMLInputElement | null>} value={value} maxLength={ASK_QUESTION_MAX} autoComplete="off" enterKeyHint="send" aria-label="Ask HAVEN AI" placeholder={placeholder} onChange={event => onType(event.target.value)} />
    <button type="submit" className="ab-send" aria-label="Send" disabled={busy || value.trim().length < 3}><ArrowUp size={18} aria-hidden="true" /></button></form>;
}

/** The text box under the conversation. The person can speak instead of typing, then checks the words and sends them. */
function Composer({ field, value, busy, voiceNote, onType, onSend }: { field: RefObject<Field | null>; value: string; busy: boolean; voiceNote: string; onType: (value: string) => void; onSend: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const speech = useDictation(onType, ASK_QUESTION_MAX);
  const { listening, guess } = speech, Icon = listening ? Square : Mic;
  const sure = guess && value.endsWith(guess) ? value.slice(0, -guess.length) : value;
  // Keep the newest words in view when they do not fit.
  useLayoutEffect(() => { if (listening && box.current) box.current.scrollTop = box.current.scrollHeight; }, [listening, value]);
  const canSend = !busy && value.trim().length >= 3;
  function send() { if (!canSend) return; speech.cancel(); onSend(); }
  return <div className="ab-foot">
    {listening && <div className="ab-listen"><p role="status"><i aria-hidden="true" />Listening</p>
      <div role="group" aria-label="Language you speak">{SPEECH_LANGUAGES.map(([code, name]) => <button key={code} type="button" aria-pressed={speech.language === code} onClick={() => speech.choose(code, value)}>{name}</button>)}</div></div>}
    {speech.problem && <p role="alert">{speech.problem}</p>}
    <form className="ab-type" data-mic={speech.supported || undefined} data-listening={listening || undefined} onSubmit={event => { event.preventDefault(); send(); }} noValidate>
      {/* The copy under the text box makes it as tall as its text. While listening it also shows the unsure words in grey. */}
      <div ref={box} className="ab-grow"><div aria-hidden="true">{sure}{sure !== value && <span>{guess}</span>}{"\u200b"}</div>
        <textarea ref={field as RefObject<HTMLTextAreaElement | null>} rows={1} value={value} maxLength={ASK_QUESTION_MAX} autoComplete="off" enterKeyHint="send" aria-label="Ask HAVEN AI" placeholder={listening ? "Speak now" : "Type a message"}
          onChange={event => { speech.cancel(); onType(event.target.value); }} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} /></div>
      {speech.supported && <button type="button" className="ab-mic" aria-label={listening ? "Stop listening" : "Speak your message"} aria-pressed={listening} onClick={() => listening ? speech.stop() : speech.start(value)}><Icon size={18} aria-hidden="true" /></button>}
      <button type="submit" className="ab-send" aria-label="Send" disabled={!canSend}><ArrowUp size={18} aria-hidden="true" /></button></form>
    <small>{listening ? `Tap the square when you are done. ${voiceNote}` : "AI can make mistakes. Check important decisions in HAVEN."}</small></div>;
}

/**
 * HAVEN AI for one role, in the header, so it stays while the person moves between pages.
 * The list and the item details are records with fixed rules. Only a typed or suggested question uses AI.
 */
export default function AskBar({ role, userId, login, page, pageName, onOpen, onOpenStay, onSaved }: { role: AttentionRole; userId: string; login: string; /** The page on screen. */ page: string; pageName: (place: Place) => string | undefined; onOpen: (place: Place) => void; /** Opens one guest's booking, check-in, checkout or payment. */ onOpenStay?: OpenStay; /** After a step was confirmed here. */ onSaved?: () => void }) {
  const attention = useAttention(userId, page);
  const [view, setView] = useState<View>("Brief");
  const [activity, setActivity] = useState(false);
  const [open, setOpen] = useState(false), [greeting, setGreeting] = useState(false), [compact, setCompact] = useState(false), [all, setAll] = useState(false);
  const [log, setLog] = useState<Entry[]>([]), [pending, setPending] = useState(""), [text, setText] = useState("");
  const root = useRef<HTMLDivElement>(null), field = useRef<Field>(null), opener = useRef<HTMLButtonElement>(null), last = useRef<HTMLElement>(null), talk = useRef<HTMLDivElement>(null), nextId = useRef(0);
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
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector('[aria-modal="true"], dialog[open]')) return;
      setOpen(false); setGreeting(false);
      if (root.current?.contains(document.activeElement)) (opener.current ?? field.current)?.focus();
    };
    document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", escape); };
  }, [open, greeting]);

  // Show the start of the newest message, because a long answer is taller than the panel.
  // Only the conversation scrolls. scrollIntoView would move the page behind it too.
  function showNewest() {
    const box = talk.current, newest = last.current;
    if (box && newest) box.scrollTop += newest.getBoundingClientRect().top - box.getBoundingClientRect().top - 24;
  }
  useEffect(() => { if (open) showNewest(); }, [open, log.length, pending]);

  // The person types where the newest message is. A phone waits for a tap, so its keyboard does not cover the list.
  useLayoutEffect(() => {
    const input = field.current;
    if (!open || compact || !input) return;
    input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length);
  }, [open, compact]);

  function show() {
    if (open) return;
    setView("Brief"); setActivity(false); setGreeting(false); setOpen(true); attention.notice(); attention.refresh();
  }
  function close() {
    if (open && root.current?.contains(document.activeElement)) opener.current?.focus({ preventScroll: true });
    setOpen(false); setGreeting(false);
  }
  function switchView(next: View) {
    setView(next); setActivity(false);
    if (talk.current) talk.current.scrollTop = 0;
  }
  function draft(prompt: string) {
    if (!text.trim()) setText(prompt);
    field.current?.focus({ preventScroll: true });
  }
  const add = (entry: NewEntry) => {
    const id = nextId.current++;
    setLog(list => [...list, { ...entry, id } as Entry]);
  };
  const changeBooking = (id: number, change: Partial<BookingState>) => setLog(list => list.map(entry => entry.id === id && entry.kind === "booking" ? { ...entry, state: { ...entry.state, ...change } } : entry));
  function pick(item: AttentionItem) { show(); attention.open(item); add({ kind: "item", item }); }
  async function ask(value: string) {
    const question = value.trim();
    if (pending || question.length < 3) return;
    show(); setText("");
    // A booking holds a guest's name, so it is read on this device and never goes to the AI, now or as an earlier message.
    const booking = isEmergency(question) ? null : readBooking(question, hotelTodayKey());
    if (booking) return add(role === "front_desk" ? { kind: "booking", question, state: newBooking(booking) } : { kind: "note", question, text: DESK_BOOKS });
    setPending(question);
    const earlier = log.flatMap(entry => entry.kind === "answer" ? [entry.answer] : entry.kind === "item" ? [asTurn(entry.item)] : []);
    const result = await askHaven(question, earlier, page);
    setPending("");
    add(typeof result === "string" ? { kind: "failed", question, problem: result } : { kind: "answer", answer: result });
  }
  // Another part of the page can ask, such as the week's plan. The newest `ask` knows the conversation so far.
  const asker = useRef(ask);
  useEffect(() => { asker.current = ask; });
  useEffect(() => {
    const asked = (event: Event) => void asker.current((event as CustomEvent<string>).detail);
    window.addEventListener(ASK_EVENT, asked);
    return () => window.removeEventListener(ASK_EVENT, asked);
  }, []);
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
  const openStay: OpenStay = (step, stay) => { close(); if (onOpenStay) onOpenStay(step, stay); else onOpen("reservations"); };
  const setOutcome = (id: number, outcome: string) => setLog(list => list.map(entry => entry.id === id && entry.kind === "answer" ? { ...entry, outcome } : entry));
  function answerEntry({ id, answer, outcome }: { id: number; answer: Answer; outcome?: string }) {
    const names = answer.read.flatMap(tool => ASK_RECORDS[tool]?.name ?? []), failed = answer.failed.flatMap(tool => ASK_RECORDS[tool]?.name ?? []);
    const offer = answer.offer, places = [...new Set([...offer?.pages ?? [], ...answer.read.flatMap(tool => ASK_RECORDS[tool]?.[role] ?? [])])].filter(place => place !== page).slice(0, 2);
    const below = <>{offer?.graph && <GraphCard graph={offer.graph} />}
      {offer?.stay && (outcome === undefined ? <StayCard step={offer.stay} today={hotelTodayKey()} onDone={text => setOutcome(id, text)} onOpen={openStay} /> : <p className={outcome ? "ab-done" : undefined} role="status">{outcome ? <><Check size={18} aria-hidden="true" />{outcome}</> : "Nothing was changed."}</p>)}
      {offer?.report && <ReportCard report={offer.report} />}
      {(places.length > 0 || Boolean(offer?.actions.length)) && <ActionButtons actions={offer?.actions ?? []}>{places.length > 0 && places.map(place => openButton(place))}</ActionButtons>}</>;
    const offered = offer?.report || offer?.stay || offer?.actions.length || offer?.pages.length;
    return <Says ai={!answer.fixed} below={below} note={answer.fixed ? undefined : names.length ? `${names.join(", ")}, ${timeOf(answer.at)}` : offered ? undefined : "No hotel records were read for this answer."}>
      <AiMarkdown text={answer.text} />
      {failed.length > 0 && <p role="note"><b>I could not read: {failed.join(", ")}.</b> This answer may be missing them.</p>}</Says>;
  }

  function bookingEntry({ id, state }: { id: number; state: BookingState }) {
    const words = state.step === "done" ? "Done." : state.step === "closed" ? "Okay." : !state.draft.name || !state.draft.room ? "Tell me who and which room." : "Please check this. Nothing is saved until you confirm.";
    return <Says below={<BookingCard state={state} today={hotelTodayKey()} onChange={change => changeBooking(id, change)} onLoaded={() => { if (id === log.at(-1)?.id) showNewest(); }} bookings={pageName("reservations") ?? "Reservations"} onOpen={openStay} />}><p>{words}</p></Says>;
  }

  const asked = new Set(log.map(entry => entry.kind === "answer" ? entry.answer.question : ""));
  const newest = log.at(-1), next = newest?.kind === "answer" ? followUps(role, newest.answer.read) : [];
  // After an item, its own buttons are the next step.
  const suggestions = pending || newest?.kind === "item" || (newest?.kind === "booking" && !["done", "closed"].includes(newest.state.step)) ? [] : [...new Set([...next, ...SUGGESTIONS[role]])].filter(question => !asked.has(question)).slice(0, MAX_SUGGESTIONS);
  const first = (onMore: () => void) => <FirstMessage data={data} items={items} all={all || (open && activity)} isOpened={attention.isOpened} onPick={pick} onMore={onMore} onRetry={attention.refresh} activity={open && activity ? attention : undefined} />;
  const mark = <span className="ab-mark" data-new={(hasNew && !open) || undefined}><Sparkles size={18} aria-hidden="true" /></span>;
  const label = open ? "Close HAVEN AI" : hasNew ? `Open HAVEN AI. ${heading(waiting)}` : "Open HAVEN AI";

  return <div ref={root} className="ab" data-compact={compact || undefined} data-open={open || undefined}>
    {open && <div className="ab-shade" aria-hidden="true" onPointerDown={close} />}
    <div className="ab-hang">
    {compact
      ? <button ref={opener} type="button" className="ab-icon" aria-label={label} aria-expanded={open} onClick={() => open ? close() : show()}>{open ? <X size={22} aria-hidden="true" /> : mark}</button>
      : <div className="ab-bar" onFocus={event => { if (event.target === field.current && text) show(); }} onClick={event => { if (event.target === field.current) show(); }}>
        <button ref={opener} type="button" className="ab-icon" aria-label={label} aria-expanded={open} onClick={() => open ? close() : show()}>{mark}</button>
        {open ? <p className="ab-title">HAVEN AI<small>{roleName(role)}</small><button type="button" className="ab-close" aria-label="Close" onClick={close}><X size={18} aria-hidden="true" /></button></p>
          : <AskForm className="ab-form" field={field} value={text} busy={Boolean(pending)} placeholder="Ask HAVEN AI" onType={value => { setText(value); show(); }} onSend={() => void ask(text)} />}</div>}
    {greeting && !open && waiting > 0 && (compact ? <div className="ab-strip" role="status">
      <button type="button" onClick={show}><b>{heading(waiting)}</b><span>See list</span><ChevronRight size={18} aria-hidden="true" /></button>
      <button type="button" className="ab-close" aria-label="Dismiss" onClick={() => setGreeting(false)}><X size={18} aria-hidden="true" /></button></div>
    : <section className="ab-panel ab-greeting" role="status" aria-label="HAVEN AI summary">
      {first(() => { setAll(true); show(); })}
      <button type="button" className="ab-close" aria-label="Dismiss" onClick={() => setGreeting(false)}><X size={18} aria-hidden="true" /></button></section>)}
    {open && <section className="ab-panel ab-talk" aria-label="HAVEN AI">
      <div className="ab-toolbar">
        <SlidingRail role="group" aria-label="HAVEN AI views" active={view} className="ab-switch">
          {(Object.keys(views) as View[]).map(name => {
            const Icon = views[name];
            return <button type="button" key={name} aria-pressed={name === view} onClick={() => switchView(name)}>
              <Icon size={16} aria-hidden="true" />{name}
            </button>;
          })}
        </SlidingRail>
        <button type="button" className="ab-history" aria-pressed={activity} aria-label="Shift activity" title="Shift activity" onClick={() => { switchView("Brief"); setActivity(!activity); }}>
          <History size={18} aria-hidden="true" />
        </button>
      </div>
      <div ref={talk} className="ab-log" aria-live="polite" tabIndex={0} role="group" aria-label="Conversation">
        {view === "Brief" ? first(() => setAll(true)) : <>
          {view === "Guide"
            ? <TaskGuide role={role} items={items} pick={pick} ask={ask} draft={draft} busy={!!pending} openButton={openButton} pageName={pageName} />
            : <Pulse role={role} openButton={openButton} />}
          {(waiting > 0 || data?.missed.length || !data) ? <button type="button" className="ab-back" onClick={() => switchView("Brief")}>
            <ClipboardList size={17} aria-hidden="true" /><strong>{waiting ? waiting + " to review" : "Shift brief"}</strong>
            <span>{items[0]?.fact ?? "Check records"}</span><ChevronRight size={17} aria-hidden="true" />
          </button> : null}
        </>}
        {log.map((entry, index) => <article key={entry.id} ref={!pending && index === log.length - 1 ? last : undefined}>
          <p className="ab-question">{entry.kind === "item" ? `Help me with this: ${entry.item.fact}` : entry.kind === "answer" ? entry.answer.question : entry.question}</p>
          {entry.kind === "item" ? itemEntry(entry) : entry.kind === "answer" ? answerEntry(entry) : entry.kind === "booking" ? bookingEntry(entry) : entry.kind === "note" ? <Says><p>{entry.text}</p></Says>
            : <Says below={<div className="ab-actions"><button type="button" disabled={Boolean(pending)} onClick={() => void ask(entry.question)}>Ask again</button></div>}><p role="alert">{entry.problem} Your list and all hotel pages still work.</p></Says>}</article>)}
        {pending && <article ref={last}><p className="ab-question">{pending}</p><Says><p className="ab-wait"><i /><i /><i /><span className="sr-only">Checking HAVEN&apos;s records</span></p></Says></article>}
        {suggestions.length > 0 && (view === "Brief" || log.length > 0) && <div className="ab-suggest">{suggestions.map(question => <button key={question} type="button" onClick={() => void ask(question)}>{question}</button>)}</div>}</div>
      <Composer field={field} value={text} busy={Boolean(pending)} voiceNote={role === "front_desk" ? "Your browser may send your voice to Google or Apple. Never say card details." : "Your browser turns your voice into text, so do not say guest names or card details."} onType={setText} onSend={() => void ask(text)} /></section>}
    </div>
  </div>;
}
