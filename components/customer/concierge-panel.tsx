"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowUp, Bath, BedDouble, CarTaxiFront, Check, ChevronDown, Clock, Coffee, Hammer, Mail, MapPin, MessageSquareText, Minus, PenLine, Phone, Plus, ShowerHead, Sparkles, X, type LucideIcon } from "lucide-react";
import AiMarkdown from "@/components/manager/ai-markdown";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { GUEST_PLACES, type ConciergeDesk } from "@/lib/concierge-guide";
import { userMessage } from "@/lib/errors";
import { askFor, clock, describe, HAS_OWN_FORM, laterThan, MOST, quantityIn, serviceName, summary, whenText, type Ticket, type When } from "./concierge-ticket";
import "./concierge.css";

type Card = "stay" | "breakfast" | "places" | "ride" | "desk";
type Turn = { id: string; from: "guest" | "hotel"; text: string; source?: string; card?: Card; tickets?: string[] };
type Stay = NonNullable<ConciergeDesk["stay"]>;
const ICONS: Record<string, LucideIcon> = { extra_towels: Bath, extra_pillows: BedDouble, toiletries: ShowerHead, housekeeping: BedDouble, maintenance: Hammer, late_check_out: Clock };
const SOURCES: Partial<Record<Card, string>> = { stay: "Your booking", breakfast: "Your booking", places: "Hotel guide", ride: "Hotel guide" };
const PROGRESS: Record<string, string> = { open: "Waiting for the team", in_progress: "The team is on it" };
const OFFLINE = "The concierge could not answer. Try again, or contact Front Desk.";
const day = (date: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00Z`));
const phoneSize = () => window.matchMedia?.("(max-width: 680px)").matches ?? false;

function DeskWays({ contact, onWrite }: { contact: ConciergeDesk["contact"]; onWrite?: () => void }) {
  return <div className="concierge-ways">
    {contact && <a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}><Phone size={18} aria-hidden /><span><strong>Call</strong><small>{contact.phone}, {contact.hours}</small></span></a>}
    {onWrite && <button type="button" onClick={onWrite}><PenLine size={18} aria-hidden /><span><strong>Write a note</strong><small>Goes to the Front Desk team</small></span></button>}
    {contact && <a href={`mailto:${contact.email}`}><Mail size={18} aria-hidden /><span><strong>Email</strong><small>{contact.email}</small></span></a>}
    <Link href="/account/help"><MessageSquareText size={18} aria-hidden /><span><strong>Help page</strong><small>{contact?.demo ? "Phone and email above are for the demo" : "Booking and payment help"}</small></span></Link></div>;
}

function InfoCard({ card, desk, onLate, onWrite }: { card: Card; desk: ConciergeDesk; onLate?: () => void; onWrite?: () => void }) {
  const { stay, breakfast } = desk;
  if (card === "desk") return <div className="concierge-info"><DeskWays contact={desk.contact} onWrite={onWrite} /></div>;
  if (card === "stay" && stay) { const leaving = stay.status === "checked_in"; return <div className="concierge-info"><p className="concierge-big">{clock(leaving ? stay.checkOutTime : stay.checkInTime)}</p>
    <p>{leaving ? `${day(stay.checkOut)}. Return your key at the Front Desk.` : `Check-in on ${day(stay.checkIn)}. Check-out is ${day(stay.checkOut)} at ${clock(stay.checkOutTime)}.`}</p>
    {leaving && onLate && <button type="button" className="concierge-do" onClick={onLate}><Clock size={16} aria-hidden />Ask for more time</button>}</div>; }
  if (card === "breakfast" && breakfast) return <div className="concierge-info"><p className="concierge-big">{breakfast.hours}</p><p>{breakfast.venue}. Booked for {breakfast.guests} {breakfast.guests === 1 ? "guest" : "guests"} each morning.</p><Link className="concierge-do" href={breakfast.href}><Coffee size={16} aria-hidden />Show breakfast pass</Link></div>;
  if (card === "ride") return <div className="concierge-info"><p><strong>Airport by car</strong></p><p>About 30 to 45 minutes, depending on traffic.</p><Link className="concierge-do" href="/account/transportation"><CarTaxiFront size={16} aria-hidden />Arrange a ride</Link></div>;
  if (card === "places") return <div className="concierge-info"><ul className="concierge-places">{GUEST_PLACES.map(place => <li key={place.name}><MapPin size={17} aria-hidden /><span><strong>{place.name}</strong><small>{place.what}</small></span><b>{place.far}</b></li>)}</ul></div>;
  return null;
}

/** A request the guest can still shape. Nothing is sent until they press Send. */
function TicketCard({ ticket, stay, services, onChange, onSend }: { ticket: Ticket; stay: Stay; services: ConciergeDesk["services"]; onChange: (part: Partial<Ticket>) => void; onSend: () => void }) {
  const ask = askFor(ticket.type), Icon = ICONS[ticket.type] ?? MessageSquareText, name = serviceName(ticket.type, services), late = ticket.type === "late_check_out", busy = ticket.status === "sending";
  const [missing, setMissing] = useState(false), note = useRef<HTMLTextAreaElement>(null), picked = JSON.stringify(ticket.when);
  if (ticket.status === "sent") return <div className="concierge-ticket" data-status="sent"><header><span><Check size={18} aria-hidden /></span><div><strong>{summary(ticket, services)}</strong><small>Sent to the hotel team</small></div></header>
    <p>{late ? `You asked to leave by ${whenText(ticket.when)}. Front Desk will confirm if it is possible and any charge.` : [ask.when && whenText(ticket.when), ticket.note.trim()].filter(Boolean).join(". ")}</p></div>;
  const options: { name: string; when: When }[] = late ? laterThan(stay.checkOutTime).map(time => ({ name: clock(time), when: { kind: "at", time } })) : stay.status === "checked_in" ? [{ name: "Now", when: { kind: "soon" } }, { name: "In 1 hour", when: { kind: "hour" } }] : [{ name: "On arrival", when: { kind: "arrival" } }];
  const custom = ticket.when.kind === "at" && !late, wrong = missing && ask.needsNote && !ticket.note.trim();
  const send = () => { if (ask.needsNote && !ticket.note.trim()) { setMissing(true); note.current?.focus(); return; } onSend(); };
  return <div className="concierge-ticket" role="group" aria-label={`${name}, not sent yet`}>
    <header><span><Icon size={18} aria-hidden /></span><div><strong>{name}</strong><small>{stay.room ? `Room ${stay.room}` : `Stay from ${day(stay.checkIn)}`}</small></div>
      {ask.one && <div className="concierge-count" role="group" aria-label="How many"><button type="button" aria-label="One less" disabled={busy || ticket.quantity < 2} onClick={() => onChange({ quantity: ticket.quantity - 1 })}><Minus size={16} aria-hidden /></button><output>{ticket.quantity}</output><button type="button" aria-label="One more" disabled={busy || ticket.quantity >= MOST} onClick={() => onChange({ quantity: ticket.quantity + 1 })}><Plus size={16} aria-hidden /></button></div>}</header>
    <div className="concierge-ticket-body">{ask.when && <fieldset disabled={busy}><legend>{ask.when}</legend><div>{options.map(option => <button type="button" key={option.name} aria-pressed={picked === JSON.stringify(option.when)} onClick={() => onChange({ when: option.when })}>{option.name}</button>)}
      {!late && <button type="button" aria-pressed={custom} onClick={() => onChange({ when: { kind: "at", time: "20:00" } })}>Pick a time</button>}</div>
      {custom && ticket.when.kind === "at" && <input type="time" aria-label="Time" value={ticket.when.time} onChange={event => { if (event.target.value) onChange({ when: { kind: "at", time: event.target.value } }); }} />}</fieldset>}
      <label>{ask.needsNote ? ask.note : `${ask.note} (optional)`}<textarea ref={note} rows={ask.needsNote ? 3 : 1} maxLength={300} disabled={busy} value={ticket.note} aria-invalid={wrong || undefined} onChange={event => onChange({ note: event.target.value })} /></label>
      {(wrong || ticket.error) && <p role="alert" className="concierge-alert">{wrong ? "Add a few words so the team knows what to do." : ticket.error}</p>}
      <button type="button" className="concierge-send" disabled={busy} onClick={send}>{busy ? "Sending…" : ticket.error ? "Try again" : ticket.type === "general" ? "Send note" : "Send request"}</button></div></div>;
}

/** Requests the hotel already has for this stay, from the hotel's own records. */
function SentRequests({ desk, reload }: { desk: ConciergeDesk; reload: () => Promise<void> }) {
  const [list, setList] = useState(false), [busy, setBusy] = useState(""), [error, setError] = useState(""), { requests } = desk;
  if (!requests.length) return null;
  const name = (item: ConciergeDesk["requests"][number]) => item.type ? serviceName(item.type, desk.services) : item.text;
  async function withdraw(item: ConciergeDesk["requests"][number]) {
    setBusy(item.id); setError("");
    try {
      const response = await fetchPublic(`/api/account/requests/${item.id}/withdraw`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: item.version }) }), body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
    } catch (cause) { setError(userMessage(cause, "Unable to withdraw. Try again.")); }
    await reload(); setBusy("");
  }
  return <div className="concierge-sent"><button type="button" aria-expanded={list} onClick={() => setList(!list)}><Check size={17} aria-hidden /><span><strong>{requests.length === 1 ? name(requests[0]) : `${requests.length} open requests`}</strong><small>{requests.length === 1 ? PROGRESS[requests[0].status] ?? "With the team" : "See or withdraw them"}</small></span><ChevronDown size={18} aria-hidden /></button>
    {list && <>{error && <p role="alert" className="concierge-alert">{error}</p>}<ul>{requests.map(item => <li key={item.id}><span><strong>{name(item)}</strong><small>{item.text.includes(": ") ? item.text.slice(item.text.indexOf(": ") + 2) : PROGRESS[item.status] ?? "With the team"}</small></span>
      {item.canWithdraw && <button type="button" disabled={Boolean(busy)} onClick={() => void withdraw(item)}>{busy === item.id ? "Withdrawing…" : "Withdraw"}<span className="concierge-sr"> {name(item)}</span></button>}</li>)}</ul></>}</div>;
}

/** On phones the panel covers the page and follows the space above the keyboard. */
function usePhoneSheet(panel: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const main = document.querySelector<HTMLElement>(".customer-main"), view = window.visualViewport;
    const fit = () => { if (main) main.inert = phoneSize(); if (view) { panel.current?.style.setProperty("--cg-height", `${view.height}px`); panel.current?.style.setProperty("--cg-top", `${view.offsetTop}px`); } };
    fit(); view?.addEventListener("resize", fit); view?.addEventListener("scroll", fit); window.addEventListener("resize", fit);
    return () => { if (main) main.inert = false; view?.removeEventListener("resize", fit); view?.removeEventListener("scroll", fit); window.removeEventListener("resize", fit); };
  }, [panel, open]);
}

export default function ConciergePanel({ host, open, onClose }: { host: Element; open: boolean; onClose: () => void }) {
  const [desk, setDesk] = useState<ConciergeDesk>(), [failed, setFailed] = useState(false), [person, setPerson] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]), [tickets, setTickets] = useState<Ticket[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const thread = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), field = useRef<HTMLInputElement>(null), last = useRef<HTMLElement>(null);
  const load = useCallback(async () => {
    try { const response = await fetchPublic("/api/account/ai/concierge", { cache: "no-store" }), body = await readResponse(response); if (!response.ok || !body.data) throw new Error("Concierge unavailable"); setDesk(body.data); setFailed(false); } catch { setFailed(true); }
  }, []);
  // Each opening shows the current stay and requests.
  useEffect(() => { if (!open) return; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [open, load]);
  useEffect(() => { if (open) (phoneSize() ? panel.current : field.current)?.focus({ preventScroll: true }); }, [open]);
  usePhoneSheet(panel, open);
  useEffect(() => { const box = thread.current, node = last.current; if (!turns.length || !box || !node) return; box.scrollTo?.({ top: node.offsetTop - box.offsetTop - 12, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [turns.length, busy]);

  const stay = desk?.stay ?? null, services = desk?.services ?? [], offers = (type: string) => Boolean(stay?.ready) && services.some(item => item.value === type);
  const add = (turn: Omit<Turn, "id">) => setTurns(all => [...all, { ...turn, id: crypto.randomUUID() }]);
  const draft = (type: string, quantity: number, note = "") => {
    const id = crypto.randomUUID(), when: When = type === "late_check_out" && stay ? { kind: "at", time: laterThan(stay.checkOutTime)[0] ?? stay.checkOutTime } : stay?.status === "checked_in" ? { kind: "soon" } : { kind: "arrival" };
    setTickets(all => [...all, { id, type, quantity, note, when, status: "draft" }]); return id;
  };
  const show = (card: Card, asked: string) => { add({ from: "guest", text: asked }); add({ from: "hotel", text: "", source: SOURCES[card], card }); };
  const request = (type: string, asked: string, quantity = 1) => { setPerson(false); add({ from: "guest", text: asked }); add({ from: "hotel", text: "Check the details, then send it.", tickets: [draft(type, quantity)] }); };
  const change = (id: string, part: Partial<Ticket>) => setTickets(all => all.map(ticket => ticket.id === id ? { ...ticket, ...part } : ticket));

  async function say(raw: string) {
    const question = raw.trim(); if (!question || busy) return;
    const history = [...turns.filter(turn => turn.text).map(turn => ({ role: turn.from === "guest" ? "user" as const : "assistant" as const, text: turn.text })), { role: "user" as const, text: question }];
    setText(""); setError(""); setBusy(true); add({ from: "guest", text: question });
    try {
      const response = await fetchPublic("/api/account/ai/concierge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history: history.slice(-6).map(item => ({ ...item, text: item.text.slice(0, 600) })) }) }), body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
      if (!body.data) { add({ from: "hotel", text: body.message ?? OFFLINE, card: "desk" }); return; }
      const wanted: string[] = body.data.actionDraft?.requestTypes ?? [], own = wanted.filter(type => type !== HAS_OWN_FORM && offers(type));
      // The AI's words describe the whole request, so they only fill the note when there is one.
      const made = own.map(type => draft(type, quantityIn(question, type), own.length === 1 && askFor(type).needsNote ? String(body.data.actionDraft.description ?? "").slice(0, 300) : ""));
      add({ from: "hotel", text: body.data.replyText, source: "AI answer", tickets: made });
    } catch (cause) { setError(userMessage(cause, OFFLINE)); setText(question); } finally { setBusy(false); }
  }
  async function send(ticket: Ticket) {
    if (!stay) return;
    const sending = ticket.sending ?? { key: crypto.randomUUID(), description: describe(ticket) };
    change(ticket.id, { status: "sending", sending, error: undefined });
    try {
      const response = await fetchPublic("/api/account/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reservationId: stay.id, requestTypes: [ticket.type], description: sending.description || undefined, idempotencyKey: sending.key }) }), body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
      change(ticket.id, { status: "sent" }); await load();
    } catch (cause) { change(ticket.id, { status: "draft", error: userMessage(cause, "Unable to submit your request.") }); }
  }

  if (!open) return null;
  const write = offers("general") ? () => request("general", "I want to write to the Front Desk") : undefined, late = offers("late_check_out") ? () => request("late_check_out", "Can I check out later?") : undefined;
  const needs = [
    desk?.breakfast && { icon: Coffee, name: "Breakfast", hint: desk.breakfast.hours, go: () => show("breakfast", "When is breakfast?") },
    offers("extra_towels") && { icon: Bath, name: "Extra towels", hint: "To your room", go: () => request("extra_towels", "Extra towels, please", 2) },
    offers("housekeeping") && { icon: BedDouble, name: "Clean my room", hint: "Choose a time", go: () => request("housekeeping", "Please clean my room") },
    offers("maintenance") && { icon: Hammer, name: "Something to fix", hint: "Tell us what it is", go: () => request("maintenance", "Something needs fixing") },
    late && { icon: Clock, name: "Late check-out", hint: "Ask for more time", go: late },
    { icon: CarTaxiFront, name: "Get a ride", hint: "Airport transfers", go: () => show("ride", "How do I get to the airport?") },
    { icon: MapPin, name: "Places nearby", hint: "Food, shops, art", go: () => show("places", "What is nearby?") },
  ].filter(item => Boolean(item)) as { icon: LucideIcon; name: string; hint: string; go: () => void }[];
  const shown = needs.length % 2 ? needs.slice(0, -1) : needs, lastGuest = turns.findLastIndex(turn => turn.from === "guest"), inHouse = stay?.status === "checked_in";

  return createPortal(<section ref={panel} id="concierge-panel" tabIndex={-1} className="concierge-desk" role="dialog" aria-label="HAVEN concierge" onKeyDown={event => { if (event.key !== "Escape") return; event.stopPropagation(); if (person) setPerson(false); else onClose(); }}>
    <header className="concierge-top"><div><h2>Concierge</h2>{stay && <p>{[stay.room && `Room ${stay.room}`, stay.type].filter(Boolean).join(", ")}</p>}</div>
      {desk && <button type="button" className="concierge-person" aria-expanded={person} aria-controls="concierge-person" onClick={() => setPerson(!person)}><Phone size={16} aria-hidden />Front Desk</button>}
      <button type="button" className="concierge-close" aria-label="Close concierge" onClick={onClose}><X size={20} aria-hidden /></button></header>
    {person && desk && <div id="concierge-person" className="concierge-person-box"><p>Speak to a person</p><DeskWays contact={desk.contact} onWrite={write} /></div>}
    {desk && <SentRequests desk={desk} reload={load} />}
    <div className="concierge-scroll" ref={thread}>
      <div className="concierge-welcome"><p className="concierge-hello">{inHouse ? "Good to have you here" : "How can we help"}{desk?.name ? `, ${desk.name}` : ""}{inHouse ? "." : "?"}</p>
        {failed && <p className="concierge-alert" role="alert">Your stay details could not be loaded. <button type="button" className="concierge-link" onClick={() => void load()}>Try again</button></p>}
        {!desk && !failed && <p className="concierge-busy" role="status">Loading your stay…</p>}
        {stay && <button type="button" className="concierge-stay" onClick={() => show("stay", inHouse ? "What time is check-out?" : "What time is check-in?")}><span><small>{inHouse ? "Check-out" : "Check-in"}</small><strong>{inHouse ? `${day(stay.checkOut)}, ${clock(stay.checkOutTime)}` : `${day(stay.checkIn)}, ${clock(stay.checkInTime)}`}</strong></span>
          <span className="concierge-nights"><small>{inHouse ? `Night ${stay.night} of ${stay.nights}` : `${stay.nights} ${stay.nights === 1 ? "night" : "nights"}`}</small>{stay.nights <= 7 && <i aria-hidden="true">{Array.from({ length: stay.nights }, (_, index) => <b key={index} data-on={index < stay.night || undefined} />)}</i>}</span></button>}
        {desk && <div className="concierge-needs" role="group" aria-label="Common needs">{shown.map(({ icon: Icon, name, hint, go }) => <button type="button" key={name} disabled={busy} onClick={go}><Icon size={20} aria-hidden /><span><strong>{name}</strong><small>{hint}</small></span></button>)}</div>}</div>
      <div className="concierge-turns" role="log" aria-live="polite">{turns.map((turn, index) => <article key={turn.id} ref={index === lastGuest ? last : undefined} className="concierge-turn" data-from={turn.from}>
        {turn.text && (turn.source === "AI answer" ? <div className="concierge-answer"><AiMarkdown text={turn.text} /></div> : <p>{turn.text}</p>)}
        {stay && turn.tickets?.map(id => { const ticket = tickets.find(item => item.id === id); return ticket && <TicketCard key={id} ticket={ticket} stay={stay} services={services} onChange={part => change(id, { ...part, sending: undefined, error: undefined })} onSend={() => void send(ticket)} />; })}
        {turn.card && desk && <InfoCard card={turn.card} desk={desk} onLate={late} onWrite={write} />}
        {turn.source && <small className="concierge-source">{turn.source === "AI answer" && <Sparkles size={13} aria-hidden />}{turn.source}</small>}</article>)}
        {busy && <p className="concierge-busy" role="status">Looking that up…</p>}{error && <p role="alert" className="concierge-alert">{error}</p>}</div>
    </div>
    <footer className="concierge-bottom"><form onSubmit={event => { event.preventDefault(); void say(text); }}><label htmlFor="concierge-ask" className="concierge-sr">Ask the concierge</label><input id="concierge-ask" ref={field} value={text} maxLength={600} autoComplete="off" enterKeyHint="send" placeholder="Ask or request anything" onChange={event => setText(event.target.value)} /><button type="submit" aria-label="Send" disabled={busy || text.trim().length < 3}><ArrowUp size={20} aria-hidden /></button></form>
      <p>Some answers are AI-generated. Check important details with the Front Desk.</p></footer>
  </section>, host);
}
