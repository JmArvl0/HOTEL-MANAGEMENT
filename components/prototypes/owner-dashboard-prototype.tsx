"use client";

import { useState } from "react";
import {
  Activity, AlertTriangle, ArrowUpRight, BedDouble, Bell, CalendarDays, CheckCircle2, ClipboardCheck,
  Clock3, Moon, Package, RefreshCw, ShieldCheck, Sun, TrendingUp, Users, Wallet, Wrench, CircleDollarSign,
} from "lucide-react";
import "./owner-dashboard-prototype.css";

type Tone = "ok" | "warn" | "block";

// Synthetic values shaped like lib/command-center.ts (the same payload the live Owner home reads).
const board = {
  serviceable: 50, occupied: 39, ready: 8, dirty: 3, blocked: 2,
  arrivals: { total: 12, remaining: 7, needsCare: 2, blocked: 1 },
  departures: { total: 9, remaining: 4, checkedOut: 5 },
};

const decisions = [
  { id: "exceptions", count: 2, label: "Owner exceptions awaiting authorization", detail: "Late checkout and refund exception", icon: ClipboardCheck, tone: "high" as const, target: "Review exceptions" },
  { id: "maintenance", count: 1, label: "Critical maintenance", detail: "Room 412 · blocks 2 arrivals", icon: Wrench, tone: "high" as const, target: "Open operations" },
  { id: "forecast", count: 93, label: "High occupancy forecast · Sat 12 Dec", detail: "Alternate room plan may be needed", icon: TrendingUp, tone: "medium" as const, target: "Open reports" },
];

const health = [
  { label: "Housekeeping backlog", value: 14, overdue: 3, unit: "rooms", icon: BedDouble, updated: "10:40" },
  { label: "Open maintenance", value: 6, overdue: 1, unit: "orders", icon: Wrench, updated: "10:38" },
  { label: "Pending guest requests", value: 5, overdue: 2, unit: "requests", icon: Bell, updated: "10:41" },
  { label: "Transportation today", value: 9, overdue: 0, unit: "trips", icon: CalendarDays, updated: "10:39" },
];

const lowStock = [
  { name: "Linen, bath towel", quantity: 18, reorder: 30, unit: "pcs" },
  { name: "Guest shampoo 30 ml", quantity: 22, reorder: 40, unit: "pcs" },
  { name: "Coffee sachet", quantity: 9, reorder: 25, unit: "box" },
];

const highDays = [
  { date: "Sat 12 Dec", occupancy: 93, quality: "Good" },
  { date: "Fri 11 Dec", occupancy: 84, quality: "Good" },
];

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export default function OwnerDashboardPrototype() {
  const [dark, setDark] = useState(false);
  const [focus, setFocus] = useState<"all" | "high">("all");
  const occupancy = pct(board.occupied, board.serviceable);
  const visibleDecisions = decisions.filter((item) => focus === "all" || item.tone === "high");
  const totalDecisions = decisions.reduce((sum, item) => sum + (item.id === "forecast" ? 0 : item.count), 0);

  return <div className={`odp${dark ? " odp-dark" : ""}`}>
    <div className="odp-shell">
      <header className="odp-band">
        <div>
          <p className="odp-eyebrow">Owner · Executive overview</p>
          <h1>Hotel performance today</h1>
          <p className="odp-sub"><Clock3 size={15} aria-hidden="true" /> Tuesday, 8 December · Asia/Manila · Updated 10:42 · Read-only</p>
        </div>
        <div className="odp-actions">
          <button type="button" className="odp-btn"><Activity size={16} aria-hidden="true" /> Executive reports</button>
          <button type="button" className="odp-btn odp-btn-primary"><RefreshCw size={16} aria-hidden="true" /> Refresh</button>
          <button type="button" className="odp-icon-btn" aria-label={`Switch to ${dark ? "light" : "dark"} preview`} onClick={() => setDark(!dark)}>
            {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <section className="odp-kpis" aria-label="Hotel snapshot">
        <article className="odp-kpi">
          <div className="odp-kpi-top"><span className="odp-chip odp-chip-ink"><BedDouble size={16} aria-hidden="true" /></span><span>Occupancy</span></div>
          <strong>{occupancy}%</strong>
          <div className="odp-meter" aria-hidden="true"><i style={{ width: `${occupancy}%` }} /></div>
          <small>{board.occupied} of {board.serviceable} serviceable rooms</small>
        </article>
        <article className="odp-kpi">
          <div className="odp-kpi-top"><span className="odp-chip odp-chip-green"><CircleDollarSign size={16} aria-hidden="true" /></span><span>Settled collections</span></div>
          <strong className="odp-money">₱184,500</strong>
          <small>Outstanding folio balance ₱42,150</small>
        </article>
        <article className="odp-kpi">
          <div className="odp-kpi-top"><span className="odp-chip odp-chip-amber"><Users size={16} aria-hidden="true" /></span><span>Arrivals remaining</span></div>
          <strong>{board.arrivals.remaining}<em> / {board.arrivals.total}</em></strong>
          <div className="odp-meter" aria-hidden="true"><i className="odp-meter-amber" style={{ width: `${pct(board.arrivals.total - board.arrivals.remaining, board.arrivals.total)}%` }} /></div>
          <small>{board.arrivals.needsCare} need room care · {board.arrivals.blocked} blocked</small>
        </article>
        <article className="odp-kpi">
          <div className="odp-kpi-top"><span className="odp-chip odp-chip-green"><CheckCircle2 size={16} aria-hidden="true" /></span><span>Rooms ready</span></div>
          <strong>{board.ready}</strong>
          <div className="odp-stack" role="img" aria-label={`${board.ready} ready, ${board.occupied} occupied, ${board.dirty} dirty, ${board.blocked} blocked`}>
            <i className="s-ready" style={{ flex: board.ready }} /><i className="s-occupied" style={{ flex: board.occupied }} /><i className="s-dirty" style={{ flex: board.dirty }} /><i className="s-blocked" style={{ flex: board.blocked }} />
          </div>
          <small className="odp-legend"><span><b className="s-ready" />Ready {board.ready}</span><span><b className="s-occupied" />Occupied {board.occupied}</span><span><b className="s-dirty" />Dirty {board.dirty}</span><span><b className="s-blocked" />Blocked {board.blocked}</span></small>
        </article>
      </section>

      <div className="odp-grid">
        <section className="odp-card" aria-labelledby="odp-health-title">
          <header className="odp-card-head"><div><h2 id="odp-health-title">Department health</h2><p>Open work and overdue items per owning team.</p></div></header>
          <ul className="odp-health">
            {health.map((item) => {
              const Icon = item.icon;
              const tone: Tone = item.overdue > 0 ? "warn" : "ok";
              return <li key={item.label}>
                <span className="odp-health-icon"><Icon size={16} aria-hidden="true" /></span>
                <div className="odp-health-copy"><strong>{item.label}</strong><small>Updated {item.updated}</small></div>
                <span className="odp-health-value"><b className="odp-num">{item.value}</b><small>open {item.unit}</small></span>
                <b className={`odp-tone odp-tone-${tone}`}>{item.overdue > 0 ? `${item.overdue} overdue` : "On track"}</b>
              </li>;
            })}
          </ul>
        </section>

        <section className="odp-card" aria-labelledby="odp-stock-title">
          <header className="odp-card-head"><div><h2 id="odp-stock-title">Low-stock supplies</h2><p>{lowStock.length} shown · the Hotel Supplies team owns replenishment.</p></div><Package size={19} aria-hidden="true" /></header>
          <ul className="odp-stock">
            {lowStock.map((item) => <li key={item.name}>
              <div className="odp-stock-copy"><strong>{item.name}</strong><small>Reorder point {item.reorder} {item.unit}</small></div>
              <div className="odp-meter odp-meter-thin" aria-hidden="true"><i className="odp-meter-warn" style={{ width: `${pct(item.quantity, item.reorder)}%` }} /></div>
              <b className="odp-num">{item.quantity} {item.unit}</b>
            </li>)}
          </ul>
        </section>
      </div>

      <section className="odp-decisions" aria-labelledby="odp-decisions-title">
        <header className="odp-card-head">
          <div><h2 id="odp-decisions-title">Requires your decision</h2><p>{totalDecisions} Owner-level items. Department teams keep execution.</p></div>
          <div className="odp-segment" role="group" aria-label="Filter decisions">
            <button type="button" aria-pressed={focus === "all"} onClick={() => setFocus("all")}>All</button>
            <button type="button" aria-pressed={focus === "high"} onClick={() => setFocus("high")}>High priority</button>
          </div>
        </header>
        <ul className="odp-decision-list">
          {visibleDecisions.map((item) => {
            const Icon = item.icon;
            return <li className={`odp-decision odp-decision-${item.tone}`} key={item.id}>
              <span className="odp-decision-icon"><Icon size={17} aria-hidden="true" /></span>
              <div className="odp-decision-copy"><strong>{item.label}</strong><small>{item.detail}</small></div>
              <b className="odp-num">{item.count}</b>
              <button type="button" className="odp-link">{item.target} <ArrowUpRight size={14} aria-hidden="true" /></button>
            </li>;
          })}
        </ul>
      </section>

      <div className="odp-grid odp-grid-3">
        <section className="odp-card" aria-labelledby="odp-forecast-title">
          <header className="odp-card-head"><div><h2 id="odp-forecast-title">High-occupancy days</h2><p>From the current occupancy forecast.</p></div><TrendingUp size={19} aria-hidden="true" /></header>
          <ul className="odp-alerts">
            {highDays.map((day) => <li key={day.date}>
              <strong>{day.date}</strong>
              <div className="odp-meter odp-meter-thin" aria-hidden="true"><i style={{ width: `${day.occupancy}%` }} /></div>
              <b className="odp-num">{day.occupancy}%</b>
              <small>{day.quality} data</small>
            </li>)}
          </ul>
        </section>

        <section className="odp-card" aria-labelledby="odp-service-title">
          <header className="odp-card-head"><div><h2 id="odp-service-title">Arrivals and departures</h2><p>Remaining today; readiness is owned by Front Desk.</p></div><CalendarDays size={19} aria-hidden="true" /></header>
          <dl className="odp-service">
            <div><dt>Arrivals</dt><dd className="odp-num">{board.arrivals.remaining} <em>of {board.arrivals.total}</em></dd><small>{board.arrivals.total - board.arrivals.remaining} already arrived</small></div>
            <div><dt>Departures</dt><dd className="odp-num">{board.departures.remaining} <em>of {board.departures.total}</em></dd><small>{board.departures.checkedOut} already checked out</small></div>
          </dl>
        </section>

        <section className="odp-card" aria-labelledby="odp-finance-title">
          <header className="odp-card-head"><div><h2 id="odp-finance-title">Financial position</h2><p>Operating date 8 Dec 2026</p></div><Wallet size={19} aria-hidden="true" /></header>
          <dl className="odp-finance">
            <div><dt>Settled collections</dt><dd>₱184,500.00</dd></div>
            <div><dt>Outstanding folio balance</dt><dd>₱42,150.00</dd></div>
          </dl>
          <p className="odp-note"><ShieldCheck size={15} aria-hidden="true" /> Read-only. Accounting owns collections, refunds, and reconciliation.</p>
        </section>
      </div>

      <p className="odp-disclaimer"><AlertTriangle size={15} aria-hidden="true" /> Prototype with synthetic values. Buttons show layout only; no approval, financial, or operational action is performed.</p>
    </div>
  </div>;
}
