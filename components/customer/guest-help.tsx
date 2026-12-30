"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  ArrowRight, ArrowUpRight, CalendarDays, ChevronDown, ChevronRight, Coffee,
  Compass, ConciergeBell, DoorOpen, KeyRound, Mail, MapPin, Moon, Phone, ReceiptText,
  RefreshCw, Search, SearchX, ShieldCheck, Wallet, X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type { HelpQuestion } from "./help-questions";
import type { publishedDesk } from "./front-desk-support";
import "./guest-help.css";

type HelpProps = {
  topics: HelpQuestion[];
  contact: ReturnType<typeof publishedDesk>;
  photo?: { src: string; alt: string };
};
const icons = {
  times: KeyRound, room: ConciergeBell, balance: ReceiptText, change: CalendarDays,
  cancel: Wallet, late: Moon, breakfast: Coffee, travel: MapPin, rules: DoorOpen,
};
const services = [
  ["Stay guide", "/account/stay-guide", Compass],
  ["My Requests", "/account/requests", ConciergeBell],
  ["Payments & Folio", "/account/payments", ReceiptText],
  ["My Reservations", "/my-reservations", CalendarDays],
  ["Privacy", "/privacy", ShieldCheck],
] as const;
const stopWords = new Set("where is the a my i can how what when do to and of please get about for in on are it you at your does if hotel me".split(" "));
const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function matches(topics: HelpQuestion[], input: string) {
  if (!input.trim()) return topics;
  const tokens = normalize(input).split(" ").filter(word => word && !stopWords.has(word));
  if (!tokens.length) return normalize(input) ? topics : [];
  return topics.map(topic => {
    const fields = [topic.question, topic.terms, [topic.answer, ...(topic.facts?.flat() ?? [])].join(" ")].map(normalize);
    const score = tokens.reduce((sum, token) => {
      const word = token.length > 3 ? token.replace(/s$/, "") : token;
      const rank = fields.findIndex(field => field.split(" ").some(part => part.startsWith(word)));
      return sum + ([8, 5, 1][rank] ?? 0);
    }, 0);
    return { topic, score };
  }).filter(row => row.score).sort((a, b) => b.score - a.score).map(row => row.topic);
}

function Retry() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button className="gh-action" type="button" disabled={pending} onClick={() => start(() => router.refresh())}>
    <RefreshCw size={16} aria-hidden />{pending ? "Checking…" : "Try again"}
  </button>;
}

function DeskActions({ contact, details = false }: { contact: NonNullable<HelpProps["contact"]>; details?: boolean }) {
  return <>
    <a className="gh-action gh-primary" href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}>
      <Phone size={17} aria-hidden />{details ? contact.phone : "Call"}
    </a>
    <a className="gh-action" href={"mailto:" + contact.email}>
      <Mail size={17} aria-hidden />{details ? contact.email : "Email"}
    </a>
  </>;
}

export function GuestHelp({ topics, contact, photo }: HelpProps) {
  const [input, setInput] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [selected, select] = useState<HelpQuestion["id"] | null>(null);
  const [deskOpen, setDeskOpen] = useState(false);
  const [broken, setBroken] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const results = matches(topics, input);
  const filtering = !!input.trim();
  const list = expanded || filtering ? results : results.slice(0, 6);
  const current = topics.find(item => item.id === selected);
  const deskHours = contact && <p>{contact.hours}{contact.demo ? " · Demo contact details" : ""}</p>;
  function change(value: string) {
    setInput(value);
    search.current?.focus({ preventScroll: true });
  }
  return <div className="guest-help">
    <header className="gh-hero">
      <div className="gh-search">
        <h1>How can we help?</h1>
        <form role="search" onSubmit={event => {
          event.preventDefault();
          if (filtering && results.length) select(results[0].id);
        }}>
          <Search size={22} aria-hidden />
          <input ref={search} type="search" name="question" aria-label="Search help" placeholder="Search questions or topics"
            autoComplete="off" value={input} maxLength={120}
            onKeyDown={event => { if (event.key === "Escape") change(""); }}
            onChange={event => setInput(event.target.value)} />
          {input && <button type="button" aria-label="Clear search" onClick={() => change("")}><X size={18} aria-hidden /></button>}
        </form>
        <div className="gh-chips">{["Check-in", "Refunds", "Breakfast"].map(value =>
          <button type="button" key={value} aria-pressed={input === value} onClick={() => change(value === input ? "" : value)}>{value}</button>)}</div>
      </div>
      <div className="gh-photo">
        <i aria-hidden />
        {photo && photo.src !== broken ?
          <Image fill sizes="(max-width: 650px) 104px, (max-width: 1100px) 30vw, 450px" src={photo.src}
            unoptimized={photo.src.startsWith("/api/")} alt={photo.alt} onError={() => setBroken(photo.src)} />
          : <ConciergeBell aria-hidden size={70} strokeWidth={1.25} />}
      </div>
    </header>

    <div className="gh-grid">
      <section className="gh-results" aria-labelledby="help-results">
        <h2 id="help-results" aria-live="polite">{filtering ? results.length ? "Search results" : "No matching questions" : "Common questions"}
          {filtering && results.length > 0 && <span className="gh-sr"> ({results.length})</span>}
        </h2>
        {list.map(topic => {
          const Icon = icons[topic.id];
          return <button type="button" className="gh-result" key={topic.id} aria-haspopup="dialog" onClick={() => select(topic.id)}>
            <Icon size={19} aria-hidden /><span>{topic.question}</span><ChevronRight size={17} aria-hidden />
          </button>;
        })}
        {!list.length && <div className="gh-empty"><SearchX size={23} aria-hidden />
          <p>Try a shorter phrase or ask Front Desk.</p>
          <button type="button" className="gh-action" onClick={() => change("")}>Show common questions</button></div>}
        {!filtering && topics.length > 6 && <button type="button" className="gh-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Fewer questions" : "All questions"} <ChevronDown size={16} aria-hidden />
        </button>}
      </section>
      <aside id="front-desk" tabIndex={-1} className="gh-contact" aria-label="Front Desk assistance">
        <div className="gh-person"><span><ConciergeBell size={25} aria-hidden /></span>
          <div><h2>Front Desk</h2>{deskHours ?? <p>Contact details are unavailable.</p>}</div>
        </div>
        {contact ? <div className="gh-controls">
          <DeskActions contact={contact} />
          <button type="button" className="gh-action gh-icon" aria-label="Front Desk details" aria-haspopup="dialog"
            onClick={() => setDeskOpen(true)}><ChevronRight size={17} aria-hidden /></button>
        </div> : <Retry />}
      </aside>
      <nav className="gh-links" aria-label="Guest services">
        {services.map(([label, href, Icon]) =>
          <Link key={href} href={href} prefetch={false}><Icon size={17} aria-hidden />{label}<ArrowUpRight size={16} aria-hidden /></Link>)}
      </nav>
    </div>

    {current && <Modal isOpen title={current.question} size="sm" className="guest-help-dialog guest-task-panel" onClose={() => select(null)}>
      <div className="gh-answer">
        {!!current.facts?.length && <dl>{current.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        <p>{current.answer}</p>
        <div className="gh-controls">
          {current.actions.map(([label, href], i) => {
            const className = "gh-action" + (!i ? " gh-primary" : "");
            return href === "#front-desk" ?
              <button type="button" key={label} className={className} onClick={() => setDeskOpen(true)}>{label}<ChevronRight size={16} aria-hidden /></button>
              : <Link key={label} href={href} prefetch={false} className={className}>{label}<ArrowRight size={16} aria-hidden /></Link>;
          })}
          {current.retry && <Retry />}
        </div>
      </div>
    </Modal>}
    {deskOpen && <Modal isOpen title="Front Desk" size="sm" className="guest-help-dialog guest-task-panel" onClose={() => setDeskOpen(false)}>
      <div className="gh-answer gh-details">
        {contact ? <>{deskHours}<DeskActions contact={contact} details /></> : <><p>Contact details are unavailable.</p><Retry /></>}
        <Link href="/account/requests" className="gh-action" prefetch={false}>My Requests<ArrowRight size={16} aria-hidden /></Link>
      </div>
    </Modal>}
  </div>;
}
