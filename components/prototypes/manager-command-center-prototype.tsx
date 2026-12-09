"use client";

import { useState, type ElementType } from "react";
import {
  AlertTriangle, ArrowUpRight, BedDouble, Bell, CalendarDays, CheckCircle2, ClipboardCheck,
  Clock3, Moon, Package, QrCode, RefreshCw, ShieldCheck, Sun, TrendingUp, Users, Wallet, Wrench,
} from "lucide-react";
import "./manager-command-center-prototype.css";

type Tone = "ok" | "warn" | "block";
type QueueKey = "arrivals" | "departures";
type Attention = { id: string; severity: "high" | "medium" | "low"; label: string; owner: string; count: number; unit: string; icon: ElementType };

// Synthetic records shaped like lib/command-center.ts so the live wiring stays a field mapping.
// Readiness labels use the live vocabulary: Ready, Occupied, Room care needed, Unassigned, Blocked.
const board = {
  serviceable: 50, occupied: 39, ready: 8, dirty: 3, blocked: 2,
  arrivals: { total: 12, remaining: 7 },
  departures: { total: 9, remaining: 4 },
};

const rows: Record<QueueKey, { id: string; room: string; time: string; readiness: string; tone: Tone }[]> = {
  arrivals: [
    { id: "HVN-2847", room: "Room 506", time: "14:30", readiness: "Room care needed", tone: "warn" },
    { id: "HVN-2852", room: "No room assigned", time: "16:00", readiness: "Unassigned", tone: "warn" },
    { id: "HVN-2859", room: "Room 320", time: "17:15", readiness: "Ready", tone: "ok" },
    { id: "HVN-2863", room: "Room 214", time: "18:00", readiness: "Ready", tone: "ok" },
    { id: "HVN-2866", room: "Room 412", time: "18:30", readiness: "Blocked", tone: "block" },
  ],
  departures: [
    { id: "HVN-2788", room: "Room 318", time: "—", readiness: "Occupied", tone: "ok" },
    { id: "HVN-2791", room: "Room 504", time: "—", readiness: "Ready", tone: "ok" },
    { id: "HVN-2794", room: "Room 221", time: "—", readiness: "Room care needed", tone: "warn" },
    { id: "HVN-2799", room: "Room 119", time: "—", readiness: "Occupied", tone: "ok" },
  ],
};

// Same seven rows as the live list, in the same order. Counts of zero show as clear.
const attention: Attention[] = [
  { id: "maint", severity: "high", label: "Critical maintenance", owner: "Maintenance", count: 1, unit: "orders", icon: Wrench },
  { id: "requests", severity: "high", label: "Overdue guest requests", owner: "Front Desk · Housekeeping", count: 2, unit: "requests", icon: Bell },
  { id: "approvals", severity: "medium", label: "Approvals waiting for you", owner: "Approvals & Escalations", count: 2, unit: "decisions", icon: ClipboardCheck },
  { id: "housekeeping", severity: "medium", label: "Overdue housekeeping", owner: "Housekeeping", count: 3, unit: "rooms", icon: BedDouble },
  { id: "stock", severity: "medium", label: "Items at or below reorder point", owner: "Hotel Supplies", count: 1, unit: "items", icon: Package },
  { id: "shortage", severity: "medium", label: "Stock shortage forecast", owner: "Hotel Supplies · next 3 days", count: 1, unit: "items", icon: Package },
  { id: "forecast", severity: "low", label: "High occupancy forecast", owner: "Predictive Analytics", count: 2, unit: "days", icon: TrendingUp },
];

const queues = [
  { label: "Housekeeping backlog", value: 14, updated: "10:40", icon: BedDouble },
  { label: "Open maintenance", value: 6, updated: "10:38", icon: Wrench },
  { label: "Pending guest requests", value: 5, updated: "10:41", icon: Bell },
  { label: "Transportation today", value: 9, updated: "10:39", icon: CalendarDays },
];

// High-risk days only, as the live forecast payload provides them.
const highDays = [
  { date: "Sat 12 Dec", occupancy: 93, quality: "Good", updated: "10:00" },
  { date: "Fri 11 Dec", occupancy: 84, quality: "Good", updated: "10:00" },
];

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export default function ManagerCommandCenterPrototype() {
  const [dark, setDark] = useState(false);
  const [queue, setQueue] = useState<QueueKey>("arrivals");
  const [focus, setFocus] = useState<"all" | "high">("all");
  const occupancy = pct(board.occupied, board.serviceable);
  const visibleAttention = attention.filter((item) => focus === "all" || item.severity === "high");
  const openItems = attention.filter((item) => item.count > 0).length;
  const queueRows = rows[queue];
  const remaining = board[queue].remaining;
  const queueMax = Math.max(1, ...queues.map((item) => item.value));

  return <div className={`mcc${dark ? " mcc-dark" : ""}`}>
    <div className="mcc-shell">
      <header className="mcc-band">
        <div>
          <p className="mcc-eyebrow">Management command center</p>
          <h1>Hotel today</h1>
          <p className="mcc-sub"><Clock3 size={15} aria-hidden="true" /> Tuesday, 8 December · Asia/Manila · Updated 10:42</p>
        </div>
        <div className="mcc-actions">
          <button type="button" className="mcc-btn mcc-btn-ghost"><CalendarDays size={16} aria-hidden="true" /> View reports</button>
          <button type="button" className="mcc-btn mcc-btn-ghost"><QrCode size={16} aria-hidden="true" /> Scan QR</button>
          <button type="button" className="mcc-btn mcc-btn-primary"><RefreshCw size={16} aria-hidden="true" /> Refresh</button>
          <button type="button" className="mcc-icon-btn" aria-label={`Switch to ${dark ? "light" : "dark"} preview`} onClick={() => setDark(!dark)}>
            {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <section className="mcc-kpis" aria-label="Hotel snapshot">
        <article className="mcc-kpi">
          <div className="mcc-kpi-top"><span className="mcc-chip mcc-chip-ink"><BedDouble size={16} aria-hidden="true" /></span><span>Occupancy</span></div>
          <strong>{occupancy}%</strong>
          <div className="mcc-meter" aria-hidden="true"><i style={{ width: `${occupancy}%` }} /></div>
          <small>{board.occupied} of {board.serviceable} serviceable rooms</small>
        </article>
        <article className="mcc-kpi">
          <div className="mcc-kpi-top"><span className="mcc-chip mcc-chip-teal"><ArrowUpRight size={16} aria-hidden="true" /></span><span>Arrivals today</span></div>
          <strong>{board.arrivals.remaining}<em> / {board.arrivals.total}</em></strong>
          <div className="mcc-meter" aria-hidden="true"><i className="mcc-meter-teal" style={{ width: `${pct(board.arrivals.total - board.arrivals.remaining, board.arrivals.total)}%` }} /></div>
          <small>{board.arrivals.total - board.arrivals.remaining} already arrived</small>
        </article>
        <article className="mcc-kpi">
          <div className="mcc-kpi-top"><span className="mcc-chip mcc-chip-amber"><Users size={16} aria-hidden="true" /></span><span>Departures today</span></div>
          <strong>{board.departures.remaining}<em> / {board.departures.total}</em></strong>
          <div className="mcc-meter" aria-hidden="true"><i className="mcc-meter-amber" style={{ width: `${pct(board.departures.total - board.departures.remaining, board.departures.total)}%` }} /></div>
          <small>{board.departures.total - board.departures.remaining} already checked out</small>
        </article>
        <article className="mcc-kpi mcc-kpi-rooms">
          <div className="mcc-kpi-top"><span className="mcc-chip mcc-chip-green"><CheckCircle2 size={16} aria-hidden="true" /></span><span>Rooms ready</span></div>
          <strong>{board.ready}</strong>
          <div className="mcc-stack" role="img" aria-label={`${board.ready} ready, ${board.occupied} occupied, ${board.dirty} dirty, ${board.blocked} blocked`}>
            <i className="s-ready" style={{ flex: board.ready }} /><i className="s-occupied" style={{ flex: board.occupied }} /><i className="s-dirty" style={{ flex: board.dirty }} /><i className="s-blocked" style={{ flex: board.blocked }} />
          </div>
          <small className="mcc-legend"><span><b className="s-ready" />Ready {board.ready}</span><span><b className="s-occupied" />Occupied {board.occupied}</span><span><b className="s-dirty" />Dirty {board.dirty}</span><span><b className="s-blocked" />Blocked {board.blocked}</span></small>
        </article>
      </section>

      <div className="mcc-grid">
        <section className="mcc-card mcc-service" aria-labelledby="mcc-service-title">
          <header className="mcc-card-head">
            <div><h2 id="mcc-service-title">Arrivals and departures</h2><p>Room readiness for guests still expected today.</p></div>
          </header>
          <div className="mcc-segment" role="tablist" aria-label="Service queue">
            <button type="button" role="tab" aria-selected={queue === "arrivals"} onClick={() => setQueue("arrivals")}>Arrivals <span>{board.arrivals.remaining} left</span></button>
            <button type="button" role="tab" aria-selected={queue === "departures"} onClick={() => setQueue("departures")}>Departures <span>{board.departures.remaining} left</span></button>
          </div>
          <div className="mcc-table" role="table" aria-label={queue === "arrivals" ? "Arrivals" : "Departures"}>
            <div className="mcc-thead" role="row"><span role="columnheader">Booking</span><span role="columnheader">Room</span><span role="columnheader">{queue === "arrivals" ? "Expected" : "Due"}</span><span role="columnheader">Readiness</span></div>
            {queueRows.map((row) => <div className="mcc-trow" role="row" key={row.id}>
              <strong role="cell">{row.id}</strong>
              <span role="cell">{row.room}</span>
              <span role="cell" className="mcc-num">{row.time}</span>
              <span role="cell"><b className={`mcc-tone mcc-tone-${row.tone}`}>{row.readiness}</b></span>
            </div>)}
          </div>
          <footer className="mcc-card-foot">
            <span>Showing {queueRows.length} of {remaining} remaining</span>
            <button type="button" className="mcc-link">Open {queue} queue <ArrowUpRight size={14} aria-hidden="true" /></button>
          </footer>
        </section>

        <section className="mcc-card mcc-attention" aria-labelledby="mcc-attention-title">
          <header className="mcc-card-head">
            <div><h2 id="mcc-attention-title">Needs attention</h2><p>{openItems} open items ranked by guest impact.</p></div>
          </header>
          <div className="mcc-segment mcc-segment-compact" role="group" aria-label="Filter by priority">
            <button type="button" aria-pressed={focus === "all"} onClick={() => setFocus("all")}>All</button>
            <button type="button" aria-pressed={focus === "high"} onClick={() => setFocus("high")}>High priority</button>
          </div>
          <ul className="mcc-attn-list">
            {visibleAttention.map((item) => {
              const Icon = item.icon;
              return <li className={`mcc-attn mcc-attn-${item.severity}${item.count === 0 ? " is-clear" : ""}`} key={item.id}>
                <span className="mcc-attn-icon"><Icon size={17} aria-hidden="true" /></span>
                <div className="mcc-attn-copy">
                  <strong>{item.label}</strong>
                  <small>{item.owner}</small>
                </div>
                <div className="mcc-attn-value">
                  <b>{item.count}</b>
                  <small>{item.count === 0 ? "clear" : item.unit}</small>
                </div>
              </li>;
            })}
          </ul>
        </section>
      </div>

      <div className="mcc-grid mcc-grid-3">
        <section className="mcc-card" aria-labelledby="mcc-queues-title">
          <header className="mcc-card-head"><div><h2 id="mcc-queues-title">Department queues</h2><p>Open work with each owning team.</p></div></header>
          <ul className="mcc-queue-list">
            {queues.map((queueItem) => {
              const Icon = queueItem.icon;
              return <li key={queueItem.label}>
                <span className="mcc-queue-icon"><Icon size={16} aria-hidden="true" /></span>
                <div className="mcc-queue-copy">
                  <div><strong>{queueItem.label}</strong><b className="mcc-num">{queueItem.value}</b></div>
                  <div className="mcc-meter mcc-meter-thin" aria-hidden="true"><i style={{ width: `${pct(queueItem.value, queueMax)}%` }} /></div>
                  <small>Updated {queueItem.updated}</small>
                </div>
              </li>;
            })}
          </ul>
        </section>

        <section className="mcc-card" aria-labelledby="mcc-forecast-title">
          <header className="mcc-card-head"><div><h2 id="mcc-forecast-title">High-occupancy days</h2><p>From the current occupancy forecast.</p></div><TrendingUp size={19} aria-hidden="true" /></header>
          <ul className="mcc-alerts">
            {highDays.map((day) => <li key={day.date}>
              <button type="button" className="mcc-link">{day.date}</button>
              <div className="mcc-meter mcc-meter-thin" aria-hidden="true"><i style={{ width: `${day.occupancy}%` }} /></div>
              <b className="mcc-num">{day.occupancy}%</b>
              <small>{day.quality} data · {day.updated}</small>
            </li>)}
          </ul>
        </section>

        <section className="mcc-card" aria-labelledby="mcc-finance-title">
          <header className="mcc-card-head"><div><h2 id="mcc-finance-title">Financial snapshot</h2><p>Operating date 8 Dec 2026</p></div><Wallet size={19} aria-hidden="true" /></header>
          <dl className="mcc-finance">
            <div><dt>Settled collections</dt><dd>₱184,500.00</dd><small>Recorded today</small></div>
            <div><dt>Outstanding folio balance</dt><dd>₱42,150.00</dd><small>Across in-house stays</small></div>
          </dl>
          <p className="mcc-note"><ShieldCheck size={15} aria-hidden="true" /> Amounts are read-only here. Accounting owns collections and adjustments.</p>
        </section>
      </div>

      <p className="mcc-disclaimer"><AlertTriangle size={15} aria-hidden="true" /> Prototype with synthetic records. Buttons show layout only; no room, approval, or financial action is performed.</p>
    </div>
  </div>;
}
