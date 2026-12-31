"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, ArrowUp, CarTaxiFront, Check, ChevronRight, ConciergeBell, Headset, ListChecks, Minus, PenLine, Plus, Sparkles, X } from "lucide-react";
import AiMarkdown from "@/components/manager/ai-markdown";
import { Modal } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { ConciergeDesk, ConciergeRequest } from "@/lib/concierge-guide";
import { userMessage } from "@/lib/errors";
import { askFor, describe, laterThan, MOST, quantityIn, serviceName, summary, whenText, type Ticket, type When } from "./concierge-ticket";
import { Action, day, Details, requestLabel, requestState, requestTime, Timeline, topics, type Topic } from "./concierge-timeline";
import "./concierge.css";
import { RequestedCheckout, RoomWishes } from "./stay-request-fields";

type Turn = { from: "guest" | "hotel"; text: string; ai?: boolean; help?: boolean; tickets?: string[] };
type Stay = NonNullable<ConciergeDesk["stay"]>;
type View = Topic | "edit" | "review" | "sent" | "request" | "withdraw" | "withdrawn";
const OFFLINE = "The concierge could not answer. Try again, or contact Front Desk.";
const phoneSize = () => window.matchMedia?.("(max-width: 680px)").matches ?? false;

function EditTicket({ ticket, stay, onChange, review }: {
  ticket: Ticket; stay: Stay; onChange: (part: Partial<Ticket>) => void; review: () => void;
}) {
  const ask = askFor(ticket.type), late = ticket.type === "late_check_out";
  const [missing, setMissing] = useState(false), note = useRef<HTMLTextAreaElement>(null);
  const options: When[] = late ? laterThan(stay.checkOutTime).map(time => ({ kind: "at", time }))
    : stay.status === "checked_in" ? [{ kind: "soon" }, { kind: "hour" }] : [{ kind: "arrival" }];
  const needsNote = ask.needsNote && !(ticket.type === "room_change" && ticket.preference && ticket.preference !== "Other");
  const custom = ticket.when.kind === "at" && !late, wrong = missing && needsNote && !ticket.note.trim();
  return <form className="cg-edit" onSubmit={event => {
    event.preventDefault();
    if (needsNote && !ticket.note.trim()) { setMissing(true); note.current?.focus(); return; }
    review();
  }}>
    {ask.one && <div className="cg-count" role="group" aria-label="Quantity">
      <strong>Quantity</strong>
      <button type="button" aria-label="One less" disabled={ticket.quantity < 2} onClick={() => onChange({ quantity: ticket.quantity - 1 })}><Minus size={16} aria-hidden /></button>
      <output>{ticket.quantity}</output>
      <button type="button" aria-label="One more" disabled={ticket.quantity >= MOST} onClick={() => onChange({ quantity: ticket.quantity + 1 })}><Plus size={16} aria-hidden /></button>
    </div>}
    {ask.when && <fieldset><legend>{ask.when}</legend><div>{options.map(when =>
      <button type="button" key={whenText(when)} aria-pressed={whenText(ticket.when) === whenText(when)} onClick={() => onChange({ when })}>{when.kind === "soon" ? "Now" : whenText(when)}</button>)}
      {!late && <button type="button" aria-pressed={custom} onClick={() => onChange({ when: { kind: "at", time: "20:00" } })}>Pick a time</button>}
    </div>
    {custom && ticket.when.kind === "at" && <input type="time" required aria-label="Time" value={ticket.when.time} onChange={event => onChange({ when: { kind: "at", time: event.target.value } })} />}</fieldset>}
    {ticket.type === "stay_extension" && <RequestedCheckout current={stay.checkOut} value={ticket.requestedCheckOut ?? ""}
      onChange={requestedCheckOut => onChange({ requestedCheckOut })} />}
    {ticket.type === "room_change" && <RoomWishes value={ticket.preference ?? ""} onChange={preference => onChange({ preference })} />}
    <label>{ask.note}{!needsNote && " (optional)"}<textarea ref={note} rows={3} maxLength={300} value={ticket.note} aria-invalid={wrong || undefined} onChange={event => onChange({ note: event.target.value })} /></label>
    {wrong && <p role="alert" className="cg-alert">Add a few words so the team knows what to do.</p>}
    <button type="submit" className="cg-primary">Review request</button>
  </form>;
}

/** Follow the space above the phone keyboard. The main page stays interactive on desktop. */
function usePhoneSheet(panel: RefObject<HTMLElement | null>, open: boolean) {
  const locked = useRef<HTMLElement[]>([]);
  const release = useCallback(() => {
    for (const node of locked.current) node.inert = false;
    locked.current = [];
  }, []);
  useEffect(() => {
    if (!open) return;
    const element = panel.current, view = window.visualViewport;
    const fit = () => {
      if (phoneSize()) {
        const shell = element?.closest(".customer-shell");
        if (shell && !locked.current.length) {
          locked.current = [...shell.querySelectorAll<HTMLElement>(":scope > .customer-main, :scope > .customer-mobile-menu, :scope > #customer-navigation")].filter(node => !node.inert);
          for (const node of locked.current) node.inert = true;
        }
        element?.setAttribute("aria-modal", "true");
      } else { release(); element?.removeAttribute("aria-modal"); }
      if (view) { element?.style.setProperty("--cg-height", `${view.height}px`); element?.style.setProperty("--cg-top", `${view.offsetTop}px`); }
    };
    fit(); view?.addEventListener("resize", fit); view?.addEventListener("scroll", fit); window.addEventListener("resize", fit);
    return () => { release(); view?.removeEventListener("resize", fit); view?.removeEventListener("scroll", fit); window.removeEventListener("resize", fit); };
  }, [panel, open, release]);
  return release;
}

export default function ConciergePanel({ host, open, onClose }: { host: Element; open: boolean; onClose: () => void }) {
  const [desk, setDesk] = useState<ConciergeDesk>(), [failed, setFailed] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]), [tickets, setTickets] = useState<Ticket[]>([]);
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [views, setViews] = useState<View[]>([]), [ticketId, edit] = useState(""), [selected, select] = useState<ConciergeRequest>();
  const [saving, setSaving] = useState(false), [problem, setProblem] = useState("");
  const thread = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), field = useRef<HTMLInputElement>(null), last = useRef<HTMLElement>(null);
  const activeStay = useRef<string | null>(null), sequence = useRef(0);
  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const response = await fetchPublic("/api/account/ai/concierge", { cache: "no-store" }), body = await readResponse(response);
      if (current !== sequence.current) return;
      if (!response.ok || !body.data) throw new Error("Concierge unavailable");
      const id = body.data.stay?.id ?? null;
      if (activeStay.current && id !== activeStay.current) {
        setTurns([]); setTickets([]); setViews([]); setText(""); setError("");
      }
      activeStay.current = id;
      setDesk(body.data); setFailed(false);
    } catch { if (current === sequence.current) { setFailed(true); setDesk(undefined); } }
  }, []);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [open, load]);
  useEffect(() => { if (open) (phoneSize() ? panel.current : field.current)?.focus({ preventScroll: true }); }, [open]);
  const release = usePhoneSheet(panel, open);
  useEffect(() => {
    const box = thread.current, node = last.current;
    if (!turns.length || !box || !node) return;
    box.scrollTo?.({ top: node.offsetTop - box.offsetTop - 12, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [turns.length, busy]);

  const stay = desk?.stay, services = desk?.services ?? [], view = views.at(-1);
  const offers = (type: string) => Boolean(stay?.ready) && services.some(item => item.value === type);
  const leave = () => { setViews([]); release(); onClose(); };
  const show = (next: View) => { setProblem(""); setViews(items => [...items, next]); };
  const back = () => { setProblem(""); setViews(items => items.slice(0, -1)); };
  const inspect = (item: ConciergeRequest) => { select(item); show("request"); };
  const navigation = { show, inspect, leave };
  const add = (turn: Turn) => setTurns(all => [...all, turn]);
  const draft = (type: string, quantity: number, note = "") => {
    const id = crypto.randomUUID();
    const when: When = type === "late_check_out" && stay ? { kind: "at", time: laterThan(stay.checkOutTime)[0] ?? stay.checkOutTime }
      : stay?.status === "checked_in" ? { kind: "soon" } : { kind: "arrival" };
    setTickets(all => [...all, { id, type, quantity, note, when, status: "draft", reservationId: stay?.id }]);
    return id;
  };
  const request = (type: string) => {
    if (!offers(type)) return;
    const id = draft(type, type === "extra_towels" ? 2 : 1);
    add({ from: "hotel", text: "", tickets: [id] }); edit(id); show("edit");
  };
  const change = (id: string, part: Partial<Ticket>) => setTickets(all => all.map(item => item.id === id ? { ...item, ...part } : item));
  const ticket = tickets.find(item => item.id === ticketId);

  async function say() {
    const question = text.trim(); if (question.length < 3 || busy) return;
    const history = [...turns.filter(turn => turn.text).map(turn => ({ role: turn.from === "guest" ? "user" as const : "assistant" as const, text: turn.text })), { role: "user", text: question }];
    setText(""); setError(""); setBusy(true); add({ from: "guest", text: question });
    try {
      const response = await fetchPublic("/api/account/ai/concierge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history: history.slice(-6).map(item => ({ ...item, text: item.text.slice(0, 600) })) }) }), body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
      if (activeStay.current !== (stay?.id ?? null)) return;
      if (!body.data) { add({ from: "hotel", text: body.message ?? OFFLINE, help: true }); return; }
      const action = body.data.actionDraft;
      if (action && action.reservationId !== stay?.id) {
        add({ from: "hotel", text: "Your stay changed. Check your stay details before requesting a service.", help: true });
        await load(); return;
      }
      const wanted: string[] = action?.requestTypes ?? [];
      const own = [...new Set(wanted.filter(offers))];
      const made = own.map(type => draft(type, quantityIn(question, type), own.length === 1 && askFor(type).needsNote ? String(action.description ?? "").slice(0, 300) : ""));
      add({ from: "hotel", text: body.data.replyText, ai: true, tickets: made });
    } catch (cause) { setError(userMessage(cause, OFFLINE)); setText(question); } finally { setBusy(false); }
  }

  async function send(item: Ticket) {
    if (!stay || !offers(item.type) || item.reservationId !== stay.id || item.status !== "draft" || saving) return;
    const sending = item.sending ?? { key: crypto.randomUUID(), description: describe(item, new Date(), desk?.timeZone) };
    setSaving(true); change(item.id, { status: "sending", sending, error: undefined });
    try {
      const response = await fetchPublic("/api/account/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        reservationId: stay.id, requestTypes: [item.type], description: sending.description || undefined, requestedCheckOut: item.requestedCheckOut, idempotencyKey: sending.key,
      }) }), body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
      change(item.id, { status: "sent" }); setViews(["sent"]); await load();
    } catch (cause) { change(item.id, { status: "draft", error: userMessage(cause, "Unable to submit your request.") }); }
    finally { setSaving(false); }
  }

  async function withdraw(item: ConciergeRequest) {
    if (saving || !item.canWithdraw) return;
    setSaving(true); setProblem("");
    try {
      const response = await fetchPublic("/api/account/requests/" + encodeURIComponent(item.id) + "/withdraw", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: item.version }) });
      if (!response.ok) throw new Error((await readResponse(response)).error);
      setViews(["withdrawn"]);
    } catch (cause) { setProblem(userMessage(cause, "Unable to withdraw. Try again.")); }
    finally { await load(); setSaving(false); }
  }

  if (!open) return null;
  const titles: Record<View, string> = { ...topics, edit: ticket ? serviceName(ticket.type, services) : "Request",
    review: "Review request", sent: "Request sent", request: selected && desk ? requestLabel(selected, desk) : "Request details",
    withdraw: "Withdraw request?", withdrawn: "Request withdrawn" };
  const selectedCurrent = desk?.requests.find(item => item.id === selected?.id && item.version === selected.version);
  const lastGuest = turns.findLastIndex(t => t.from === "guest");
  const modal = view && <Modal key={view} isOpen title={titles[view]} size="sm" focusableBody className="cg-dialog"
    onClose={() => setViews([])} closeOnEscape={!saving} closeOnOverlayClick={!saving} showCloseButton={!saving} confirmDiscard={false}
    footer={view === "review" && ticket ? <>
      <button type="button" className="btn btn-soft" disabled={saving} onClick={back}>Edit</button>
      <button type="button" className="btn btn-accent" disabled={saving || !offers(ticket.type)} onClick={() => send(ticket)}>
        {saving ? "Sending…" : ticket.error ? "Try again" : ticket.type === "general" ? "Send note" : "Send request"}
      </button></> : undefined}>
    <div className="cg-detail">
      {views.length > 1 && view !== "review" && <button type="button" className="cg-link" disabled={saving} onClick={back}><ArrowLeft size={16} aria-hidden />Back</button>}
      {view === "sent" || view === "withdrawn" ? <>
        <p role="status">{view === "sent" ? "Sent to the hotel team" : "Your request was withdrawn."}</p>
        {desk && <button type="button" className="cg-primary" onClick={() => setViews(["requests"])}>View requests</button>}
      </> : !desk ? <Link href="/account/help#front-desk" onNavigate={leave}>Contact Front Desk</Link>
      : view === "edit" ? ticket && stay && <EditTicket ticket={ticket} stay={stay} review={() => show("review")} onChange={part => change(ticket.id, { ...part, sending: undefined, error: undefined })} />
      : view === "review" ? ticket && stay && <>
        <dl>
          <div><dt>Stay</dt><dd>{stay.room ? "Room " + stay.room : day(stay.checkIn)}</dd></div>
          <div><dt>Request</dt><dd>{summary(ticket, services)}</dd></div>
          {ticket.preference && ticket.preference !== "Other" && <div><dt>Preferred change</dt><dd>{ticket.preference}</dd></div>}
          {ticket.requestedCheckOut && <div><dt>New check-out</dt><dd>{day(ticket.requestedCheckOut)}</dd></div>}
          {askFor(ticket.type).when && <div><dt>Requested time</dt><dd>{whenText(ticket.when)}</dd></div>}
          {ticket.note.trim() && <div><dt>Note</dt><dd>{ticket.note.trim()}</dd></div>}
        </dl>
        <p>{["stay_extension", "late_check_out", "room_change"].includes(ticket.type) ? "Front Desk will confirm availability and any extra charges." : "The hotel team will review your request."}</p>
        {ticket.error && <p className="cg-alert" role="alert">{ticket.error}</p>}
      </> : view === "request" || view === "withdraw" ? selected && <>
        <p>{selected.text}</p>
        {selected.requestedCheckOut && <p>Requested check-out · {day(selected.requestedCheckOut)}</p>}
        {selectedCurrent ? <><p>{requestState(selected)} · Sent {requestTime(selected, desk)}</p>
          {selected.canWithdraw && (view === "request" ?
            <button type="button" className="btn btn-soft" onClick={() => show("withdraw")}>Withdraw request</button> :
            <button type="button" className="btn btn-accent danger-action" disabled={saving} onClick={() => withdraw(selected)}>{saving ? "Withdrawing…" : "Withdraw"}</button>)}
        </> : <p>The request changed. Check My Requests for its current status.</p>}
        {problem && <p className="cg-alert" role="alert">{problem}</p>}
      </> : <Details {...navigation} desk={desk} topic={view} request={request} />}
    </div>
  </Modal>;

  return createPortal(<>
    <section ref={panel} id="concierge-panel" tabIndex={-1} className="concierge-desk" role="dialog" aria-label="HAVEN concierge"
      onKeyDown={event => { if (event.key === "Escape" && !view) { event.stopPropagation(); leave(); } }}>
      <header className="cg-header">
        <span className="cg-logo"><ConciergeBell size={21} aria-hidden /></span>
        <div><h2>Concierge</h2>{stay && <button type="button" onClick={() => show("stay")}>{stay.room ? "Room " + stay.room : "Stay details"}<ChevronRight size={14} aria-hidden /></button>}</div>
        <button type="button" className="cg-desk" onClick={() => show("desk")}><Headset size={16} aria-hidden />Front Desk</button>
        <button type="button" className="cg-close" aria-label="Close concierge" onClick={leave}><X size={20} aria-hidden /></button>
      </header>
      <div className="cg-scroll" ref={thread}>
        {failed && <div role="alert" className="cg-plan"><p>Your stay details could not be loaded.</p><button type="button" className="cg-primary" onClick={load}>Try again</button></div>}
        {!failed && !desk && <p role="status">Loading your stay…</p>}
        {desk && <Timeline {...navigation} desk={desk} />}
        <div className="cg-history" role="log" aria-live="polite">{turns.map((turn, index) => <article key={index}
          ref={index === lastGuest ? last : undefined} data-from={turn.from}>
          {turn.ai && <span className="cg-label"><Sparkles size={14} aria-hidden />AI answer</span>}
          {turn.text && (turn.ai ? <AiMarkdown text={turn.text} /> : <p>{turn.text}</p>)}
          {turn.help && <Action label="Contact Front Desk" icon={Headset} onClick={() => show("desk")} />}
          {turn.tickets?.map(id => {
            const draft = tickets.find(t => t.id === id);
            if (!draft || draft.reservationId !== stay?.id) return null;
            return <Action key={id} label={summary(draft, services)} icon={draft.status === "sent" ? Check : PenLine}
              detail={draft.status === "sent" ? "Sent to the hotel team" : "Review draft"}
              onClick={() => { edit(id); show(draft.status === "sent" ? "requests" : "edit"); }} />;
          })}
        </article>)}
          {busy && <p role="status">Looking that up…</p>}{error && <p role="alert" className="cg-alert">{error}</p>}
        </div>
      </div>
      <footer className="cg-bottom">
        {stay?.ready && <div className="cg-shortcuts">
          <button type="button" disabled={busy} onClick={() => show("services")}><ConciergeBell size={17} aria-hidden />Services</button>
          <button type="button" onClick={() => show("requests")}><ListChecks size={17} aria-hidden />Requests</button>
          <button type="button" onClick={() => show("rides")}><CarTaxiFront size={17} aria-hidden />Rides</button>
        </div>}
        <form onSubmit={event => { event.preventDefault(); void say(); }}>
          {desk && <button type="button" aria-label="More options" disabled={busy} onClick={() => show("more")}><Plus size={19} aria-hidden /></button>}
          <input readOnly={busy} aria-label="Ask the concierge" ref={field} value={text} maxLength={600} autoComplete="off" enterKeyHint="send"
            placeholder="Ask the concierge…" onChange={event => setText(event.target.value)} />
          <button type="submit" aria-label="Send" disabled={busy || text.trim().length < 3}><ArrowUp size={20} aria-hidden /></button>
        </form>
        <p>AI answers can be wrong. Check with Front Desk.</p>
      </footer>
    </section>
    {modal}
  </>, host);
}
