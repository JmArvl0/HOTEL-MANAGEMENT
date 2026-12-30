"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, BedDouble, BellRing, CalendarPlus, CarFront, ChartColumn, CheckCheck, ChevronRight,
  ClipboardCheck, Coins, CreditCard, DoorOpen, HandCoins, HardHat, Inbox, Layers, Mail, Package, RefreshCw,
  Search, ShieldCheck, UserRound, Wrench, type LucideIcon } from "lucide-react";
import { timeOf } from "@/components/haven-ai/figure-dialog";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { AttentionRole, AttentionItem, Place } from "@/lib/ai/attention";
import type { Graph } from "@/lib/ai/graph";
import { pulseNames, pulseViews, type PulseName } from "@/lib/ai/pulse";
import { GraphCard } from "./graph-card";

const icons: Partial<Record<Place, LucideIcon>> = {
  room_rack: BedDouble, operations: DoorOpen, reservations: BedDouble, guest_requests: BellRing,
  cash_shifts: CreditCard, transportation: CarFront, housekeeping_tasks: CheckCheck, staff_duty: HardHat,
  maintenance_orders: Wrench, room_types: Coins, financial: HandCoins, reconciliation: HandCoins, inventory: Package,
  integration_status: Mail, users: UserRound, security: ShieldCheck, system: Layers,
};

export function WorkIcon({ item, large }: { item: AttentionItem; large?: boolean }) {
  const Icon = icons[item.place] ?? ClipboardCheck;
  return <span aria-hidden="true" className={large ? "ab-illustration" : "ab-stamp"}><Icon size={large ? 50 : 18} strokeWidth={large ? 1.4 : 1.8} /></span>;
}

type GuideTask = { name: string; title: string; steps: string[]; icon: LucideIcon; place?: Place; question?: string; prompt?: string };
const repair = { name: "Report a repair", title: "Describe the problem", steps: ["Room number", "Problem", "Review priority"], icon: Wrench, prompt: "Report a problem in room " };
const rooms: GuideTask = { name: "Find a room", title: "Check room readiness", steps: ["Choose room", "Check status", "Review blockers"], icon: Search, place: "room_rack" };
const tasks: Record<AttentionRole, GuideTask[]> = {
  front_desk: [
    { name: "New booking", title: "Check room availability", steps: ["Find guest", "Choose stay", "Review total"], icon: CalendarPlus, question: "Book a guest" },
    { name: "Manage a stay", title: "What does the guest need?", steps: ["Room number", "Describe change", "Review stay"], icon: BedDouble, prompt: "For the guest in room " },
    rooms, repair,
  ],
  manager: [
    { name: "Inspect a room", title: "Review completed cleaning", steps: ["Check room", "Inspect work", "Decide"], icon: CheckCheck, place: "housekeeping_tasks" },
    rooms,
    { name: "Staff coverage", title: "Check team workload", steps: ["Review coverage", "Find open tasks"], icon: HardHat, place: "staff_duty" },
  ],
  owner: [
    { name: "Review rates", title: "Check proposed room rates", steps: ["Compare price", "Check dates", "Decide"], icon: Coins, place: "room_types" },
    { name: "Cash review", title: "Reconcile collections", steps: ["Review shifts", "Check differences"], icon: HandCoins, place: "financial" },
    { name: "Operations", title: "Check rooms by floor", steps: ["Choose floor", "Review open work"], icon: DoorOpen, place: "operations" },
  ],
  housekeeping: [
    { name: "My rooms", title: "Check your cleaning list", steps: ["Pick room", "Complete checklist", "Submit"], icon: BedDouble, place: "housekeeping_tasks" },
    { name: "Guest requests", title: "Review deliveries", steps: ["Check room", "Deliver items", "Update status"], icon: BellRing, place: "guest_requests" }, repair,
  ],
  maintenance: [
    { name: "My repairs", title: "Review assigned work", steps: ["Check issue", "Repair", "Verify"], icon: HardHat, place: "maintenance_orders" }, repair,
    { name: "Supplies", title: "Check parts on hand", steps: ["Find item", "Check stock"], icon: Package, place: "inventory" },
  ],
  admin: [
    { name: "Connections", title: "Check service delivery", steps: ["Check status", "Review failures"], icon: Mail, place: "integration_status" },
    { name: "Accounts", title: "Review access", steps: ["Find account", "Check role", "Review access"], icon: UserRound, place: "users" },
    { name: "Sign-ins", title: "Review security events", steps: ["Choose date", "Inspect activity"], icon: ShieldCheck, place: "security" },
    { name: "System health", title: "Check the latest updates", steps: ["Check services", "Review failures"], icon: Layers, place: "system" },
  ],
};

type Tools = { role: AttentionRole; openButton: (place?: Place, primary?: boolean) => ReactNode };
export function TaskGuide({ role, items, pick, ask, draft, openButton, pageName, busy }: Tools & {
  pageName: (place: Place) => string | undefined;
  items: AttentionItem[]; pick: (item: AttentionItem) => void; ask: (text: string) => void; draft: (text: string) => void; busy: boolean;
}) {
  const [index, setIndex] = useState(0);
  const choices = tasks[role].filter(({ place }) => !place || pageName(place) || items.some(item => item.place === place));
  const task = choices[index] ?? choices[0];
  if (!task) return <p role="status">No guided tasks are available.</p>;
  const { title, steps, icon: Icon, place, prompt, question } = task;
  const record = place && task !== rooms ? items.find(item => item.place === place) : undefined;
  return <div className="ab-guide">
    <div className="ab-choices" role="group" aria-label="Guided tasks">
      {choices.map((item, i) => <button type="button" key={item.name} aria-pressed={task === item} onClick={() => setIndex(i)}>
        {item.name}<ChevronRight size={16} aria-hidden="true" /></button>)}
    </div>
    <div className="ab-instructions">
      <span className="ab-stamp"><Icon size={22} aria-hidden="true" /></span><h2>{title}</h2>
      <ol>{steps.map((step, i) => <li key={step}><span>{i + 1}</span>{step}</li>)}</ol>
      {record && <p>{record.fact}</p>}
      <div className="ab-actions">
        {record ? <button className="ab-main" type="button" onClick={() => pick(record)}>Review details <ArrowRight size={16} aria-hidden="true" /></button>
          : place ? openButton(place, true)
          : <button className="ab-main" type="button" disabled={busy} onClick={() => question ? ask(question) : draft(prompt ?? "")}>
            {question ? steps[0] : "Write a message"} <ArrowRight size={16} aria-hidden="true" /></button>}
      </div>
    </div>
  </div>;
}

type Snapshot = { graph: Graph | null; readAt: string };
function ChartRead({ chart, openButton }: Pick<Tools, "openButton"> & { chart: PulseName }) {
  const [result, setResult] = useState<Snapshot | null>(), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic("/api/ai/pulse?chart=" + chart, { signal: controller.signal, cache: "no-store" });
        const body = await readResponse(response);
        if (!controller.signal.aborted) setResult(response.ok && body.readAt ? { graph: body.data, readAt: body.readAt } : null);
      } catch { if (!controller.signal.aborted) setResult(null); }
    }
    void load();
    return () => controller.abort();
  }, [attempt, chart]);
  const refresh = () => { setResult(undefined); setAttempt(n => n + 1); };
  if (result === undefined) return <p className="ab-loading" role="status"><ChartColumn size={18} aria-hidden="true" />Checking records…</p>;
  return <>
    {result?.graph ? <GraphCard graph={result.graph} /> : <p className="ab-loading" role="status"><Inbox size={18} aria-hidden="true" />
      {result ? "Not enough records to draw this chart." : "We couldn’t load this chart."}</p>}
    <div className="ab-actions">
      {openButton(chart === "delivery" ? "integration_status" : chart === "income" ? "overview" : "insights")}
      <button type="button" onClick={refresh}><RefreshCw size={15} aria-hidden="true"/>{result ? "Refresh" : "Try again"}</button>
      {result && <small>Updated {timeOf(result.readAt)}</small>}
    </div>
  </>;
}

export function Pulse({ role, openButton }: Tools) {
  const views = pulseViews(role);
  const [selected, setSelected] = useState(views[0]);
  const chart = views.includes(selected) ? selected : views[0];
  return <div className="ab-pulse">
    {views.length > 1 && <SlidingRail active={chart} className="ab-switch" role="group" aria-label="Chart" scrollControls>
      {views.map(view => <button key={view} type="button" aria-pressed={chart === view} onClick={() => setSelected(view)}>{pulseNames[view]}</button>)}
    </SlidingRail>}
    <ChartRead key={chart} chart={chart} openButton={openButton} />
  </div>;
}
