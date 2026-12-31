"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowDownUp, ArrowRight, BedDouble, ChevronLeft, ChevronRight, FileText, History, ReceiptText, Search } from "lucide-react";
import { formatStayDate } from "@/lib/format";
import { Modal } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { Activity, ActivityGroup } from "./stay-activity";
import styles from "./activity-timeline.module.css";

type Props = {
  events: Activity[];
  reference: string;
  onFolio: () => void;
  onStay: () => void;
  guest?: boolean;
  onReceipt?: (id: string) => void;
  onRequest: (id: string) => void;
  onRooms?: () => void;
};
const filters = ["All", "Stay", "Rooms", "Folio"] as const;

export function ActivityTimeline({ events, guest, reference, onFolio, onStay, onReceipt, onRequest, onRooms }: Props) {
  const [group, setGroup] = useState<"All" | ActivityGroup>("All");
  const [query, setQuery] = useState("");
  const [oldest, setOldest] = useState(false);
  const [selected, setSelected] = useState("");
  const [dialog, setDialog] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const aside = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const words = query.toLowerCase().replaceAll(",", "").trim().split(/\s+/);
  const rows = events.filter(row => (group === "All" || row.group === group) && words.every(word => row.search.includes(word)));
  if (oldest) rows.reverse();
  const position = Math.max(0, rows.findIndex(event => event.id === selected));
  const current = rows[position];
  const opened = events.find(row => row.id === dialog.at(-1));

  function step(index: number, focus = false) {
    const row = rows[index];
    if (!row) return;
    setSelected(row.id);
    const button = list.current?.querySelectorAll("button")[index];
    if (focus) button?.focus({ preventScroll: true });
    button?.scrollIntoView?.({ block: "nearest" });
  }

  function leave(action: () => void) {
    if (opened) {
      setDialog([]);
      // Let the event dialog restore focus before focusing a different tab or dialog.
      requestAnimationFrame(action);
    } else action();
  }

  function detail(row: Activity, full = false) {
    const related = row.related && events.find(e => e.id === row.related?.id);
    const receipt = row.receipt;
    return <div className={styles.detail} key={row.id}>
      <div className={styles.stamp}>
        <time dateTime={row.at}>{row.stamp}</time>
        {row.status && <span>{row.status}</span>}
      </div>
      {!full && <h3>{row.title}</h3>}
      {row.amount && <div className={styles.amount}><span>{row.amountLabel || "Amount"}</span><strong>{row.amount}</strong></div>}
      {row.transfer && <div className={styles.transfer}>
        <span>From<strong>{row.transfer[0]}</strong></span>
        <ArrowRight size={20} aria-hidden /><span>To<strong>{row.transfer[1]}</strong></span>
      </div>}
      <dl>
        {row.facts.map(([key, fact]) => <div key={key}><dt>{key}</dt><dd>{fact}</dd></div>)}
        {full && <div><dt>Booking</dt><dd>{reference}</dd></div>}
      </dl>
      <div className={styles.actions}>
        {!full && <button type="button" aria-haspopup="dialog" onClick={() => setDialog([row.id])}>
          <FileText size={16} aria-hidden />View details
        </button>}
        {receipt && guest && <Link href={"/account/receipts/" + encodeURIComponent(receipt)} prefetch={false}>
          <ReceiptText size={16} aria-hidden />View receipt
        </Link>}
        {receipt && onReceipt && <button type="button" onClick={() => leave(() => onReceipt(receipt))}>
          <ReceiptText size={16} aria-hidden />Issue receipt
        </button>}
        {related && <button type="button" onClick={() => setDialog(previous => {
          const found = previous.indexOf(related.id);
          return found < 0 ? [...previous, related.id] : previous.slice(0, found + 1);
        })}>{row.related?.label}<ArrowRight size={16} aria-hidden /></button>}
        {row.group === "Folio" && <button type="button" onClick={() => leave(onFolio)}>View folio<ArrowRight size={16} aria-hidden /></button>}
        {row.request && <button type="button" onClick={() => leave(() => onRequest(row.request!))}>
          {guest ? "View request" : "Guest requests"}<ArrowRight size={16} aria-hidden />
        </button>}
        {row.group === "Stay" && !row.request && <button type="button" onClick={() => leave(onStay)}>Stay details<ArrowRight size={16} aria-hidden /></button>}
        {row.group === "Rooms" && onRooms && <button type="button" onClick={() => leave(onRooms)}><BedDouble size={16} aria-hidden />Room history</button>}
      </div>
    </div>;
  }

  return <section className={styles.timeline} aria-label={guest ? "Your stay history" : "Reservation history"}>
    {!events.length ? <div className={styles.empty}><History size={22} aria-hidden />No recorded activity</div> : <>
      <div className={styles.controls}>
        <SlidingRail role="group" aria-label="Event type" active={group}>
          {filters.filter(kind => !guest || kind !== "Rooms").map(kind =>
            <button key={kind} type="button" aria-pressed={kind === group} onClick={() => {
              setGroup(kind);
              setSelected("");
            }}>{kind}</button>)}
        </SlidingRail>
        <div className={styles.tools}>
          <label><Search size={16} aria-hidden /><input type="search" ref={search} aria-label="Search activity"
            placeholder="Search" value={query} onChange={e => {setQuery(e.target.value); setSelected("");}} /></label>
          <button type="button" aria-label={oldest ? "Show newest first" : "Show oldest first"} onClick={() => {
            setOldest(!oldest);
            setSelected("");
          }}><ArrowDownUp size={15} aria-hidden />{oldest ? "Oldest" : "Newest"}</button>
        </div>
      </div>
      {!current ? <div className={styles.empty}>
        <strong role="status">No matching activity</strong>
        <button type="button" onClick={() => { setGroup("All"); setQuery(""); search.current?.focus(); }}>Clear filters</button>
      </div> : <div className={styles.split}>
        <div ref={list} className={styles.list} role="group" aria-label="Activity by date" onKeyDown={e => {
          if (e.altKey || e.ctrlKey || e.metaKey) return;
          const index = Array.from(e.currentTarget.querySelectorAll("button")).indexOf(e.target as HTMLButtonElement);
          const target = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[e.key];
          if (index < 0 || target === undefined) return;
          e.preventDefault();
          step(target, true);
        }}>
          {rows.map((row, i) => <div key={row.id}>
            {row.day !== rows[i - 1]?.day && <h3 className={styles.date}>{formatStayDate(row.day)}</h3>}
            <button type="button" className={styles.event} data-group={row.group} data-linked={row.day === rows[i + 1]?.day}
              aria-current={current === row ? "true" : undefined} aria-keyshortcuts="ArrowUp ArrowDown Home End"
              onClick={() => {
                setSelected(row.id);
                if (row === current || (aside.current && getComputedStyle(aside.current).display === "none")) setDialog([row.id]);
              }}>
              <span className={styles.icon}><row.icon size={17} aria-hidden /></span>
              <span className={styles.copy}>
                <strong>{row.title}</strong>
                <span><time dateTime={row.at}>{row.clock || "Business date"}</time>
                  {row.note && <> · {row.note}</>}{row.status && <> · {row.status}</>}</span>
              </span>
              {row.amount && <span className={styles.money}>{row.amount}</span>}
              <ChevronRight size={16} aria-hidden />
            </button>
          </div>)}
        </div>
        <aside ref={aside} aria-label="Selected activity" className={styles.inspector}>
          <div className={styles.navigation}>
            <span aria-live="polite">Event {position + 1} of {rows.length}</span>
            <button type="button" disabled={!position} aria-label="Previous event" onClick={() => step(position - 1)}><ChevronLeft size={17} aria-hidden /></button>
            <button type="button" disabled={position + 1 >= rows.length} aria-label="Next event" onClick={() => step(position + 1)}><ChevronRight size={17} aria-hidden /></button>
          </div>
          {detail(current)}
        </aside>
      </div>}
    </>}
    {opened && <Modal isOpen title={opened.title} size="sm" onClose={() => setDialog([])}>
      <div className={styles.timeline}>
        {dialog.length > 1 && <button className={styles.back} type="button" onClick={() => setDialog(dialog.slice(0, -1))}>
          <ChevronLeft size={16} aria-hidden />Back to event
        </button>}
        {detail(opened, true)}
      </div>
    </Modal>}
  </section>;
}
