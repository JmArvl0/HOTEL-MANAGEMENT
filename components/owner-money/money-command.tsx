"use client";

import { useState } from "react";
import { ArrowRight, BedDouble, BookOpen, ChevronRight, CircleCheck, Clock3, ContactRound, Landmark, Wallet } from "lucide-react";
import { dateOf, hours, offBy } from "@/components/cash-review/review-dialog";
import { peso, stayText } from "@/components/folios/folio-dialog";
import { addUp, isDue } from "@/lib/folios";
import { addUpMoney, extraPaid, FINANCE_STATE, withFinance, type OwnerMoney } from "@/lib/owner-money";
import type { Opened } from "./haven-money";
import { plural } from "./money-parts";
import { MoneyTrend } from "./money-trend";

type Props = { money: OwnerMoney; live: boolean; onOpen: (next: Opened) => void; bills: () => void };

function Priority({ money, live, onOpen }: Omit<Props, "bills">) {
  const payment = money.online[0];
  const refund = money.records.find(withFinance) ?? money.records.find(row => row.kind === "refund" && row.state === "back");
  const returned = refund?.state === "back";
  const drawer = money.drawers.find(row => !row.reviewed);
  const target: Opened | undefined = payment ? { kind: "online", row: payment } : refund ? { kind: "record", row: refund }
    : !money.unsent.length && drawer ? { kind: "drawer", row: drawer } : undefined;
  const action = payment ? live ? "Check payment" : "Open payment"
    : refund ? returned ? live ? "Send it again" : "See why" : live ? "Record Finance's answer" : "Open refund"
    : live ? "Review drawer" : "Open drawer";
  return <section className="si-box hm-priority" aria-label="Look at this first">
    <header className="hm-between"><h2>First up</h2>{target && <span className="hm-state" data-tone={payment?.late || returned ? "bad" : "warn"}>
      <Clock3 size={15} aria-hidden />{payment ? payment.late ? "Late payment" : "Check payment" : refund ? returned ? "Returned" : refund.wait ? plural(refund.wait, "day") + " waiting" : "Sent today" : "Needs review"}
    </span>}</header>
    {payment ? <>
      <div><h3>{payment.guest}</h3><p>Online payment · {dateOf(payment.at)}</p></div>
      <strong className="hm-figure">{peso(payment.amount)}</strong>
      <p>{payment.late ? "Paid after the room was released." : "Checkout may not have finished."}</p>
    </> : refund ? <>
      <div><h3>{refund.who}</h3><p>Refund · {FINANCE_STATE[refund.state]}</p></div>
      <strong className="hm-figure">{peso(refund.amount)}</strong>
      <p>{returned ? refund.note || "Check what needs correcting." : refund.about || "Confirm Finance’s answer before recording it."}</p>
    </> : money.unsent.length ? <>
      <h3>{plural(money.unsent.length, "refund")} did not reach Finance</h3>
      <p>Ask the system administrator to check delivery.</p>
    </> : drawer ? <>
      <div><h3>{drawer.who}</h3><p>Cash drawer · {dateOf(drawer.closedAt)}</p></div>
      <strong className="hm-figure">{offBy(drawer)}</strong><p>{hours(drawer)}</p>
    </> : <div className="hm-clear"><CircleCheck size={26} aria-hidden /><h3>Nothing needs you right now</h3></div>}
    {target && <button type="button" className="si-button primary" aria-haspopup="dialog" onClick={() => onOpen(target)}>{action}<ArrowRight size={16} aria-hidden /></button>}
  </section>;
}

const LIMIT = 8;
function Flow({ money, onOpen, bills }: Omit<Props, "live">) {
  const { online, records, unsent, drawers, folios } = money;
  const returned = records.filter(row => row.kind === "refund" && row.state === "back"), out = records.filter(withFinance);
  const waiting = drawers.filter(row => !row.reviewed);
  const due = folios.filter(isDue), extra = extraPaid(folios, records);
  const mine = online.length + returned.length + unsent.length;
  const lanes = [
    { name: "You", icon: ContactRound, count: mine, hint: mine ? `${mine} to review` : "Nothing is waiting for you.", tone: "bad" },
    { name: "Finance", icon: Landmark, count: out.length, hint: out.length ? `${peso(addUpMoney(out))} in refunds` : "Finance has answered every refund.", tone: "held" },
    { name: "Day-close Manager", icon: Wallet, count: waiting.length, hint: waiting.length ? plural(waiting.length, "drawer") + " to review" : "All reviewed", tone: "warn" },
    { name: "Guests", icon: BedDouble, count: due.length + extra.length,
      hint: [due.length && `${peso(addUp(due, "due"))} to collect`, extra.length && plural(extra.length, "credit")].filter(Boolean).join(" · ") || "No balance due", tone: "ok" },
  ];
  const [choice, choose] = useState<number>();
  const [limit, show] = useState(LIMIT);
  const active = choice ?? Math.max(0, lanes.findIndex(lane => lane.count > 0));
  const lane = lanes[active];
  const line = (target: Extract<Opened, { kind: "record" | "online" | "bill" | "drawer" }>, name: string, value: string, about: string, warning = false) =>
    <button className="hm-work" type="button" key={target.kind + target.row.id} aria-haspopup="dialog" onClick={() => onOpen(target)}>
      <span><strong>{name}</strong><small>{about}</small></span><b data-tone={warning ? "bad" : undefined}>{value}</b><ChevronRight size={16} aria-hidden />
    </button>;
  return <section className="hm-flow" aria-label="Pending handoffs">
    <div className="si-box hm-map"><h2>Who has it now</h2>
      <div className="hm-tree" role="group" aria-label="Handoff by responsibility">
        <span className="hm-hub" aria-hidden><Landmark size={24} />Haven</span>
        <div className="hm-branches">{lanes.map(({ name, icon: Icon, hint, tone, count }, index) => <button
          key={name} className="hm-node" type="button" data-tone={count ? tone : undefined} aria-pressed={index === active}
          onClick={() => { choose(index); show(LIMIT); }}>
          <svg className="hm-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <path d={index < 2 ? "M0 50 C52 50 48 0 100 0" : "M0 50 C52 50 48 100 100 100"} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="hm-icon"><Icon size={18} aria-hidden /></span><span><strong>{name}</strong><small>{hint}</small></span>
          <ChevronRight size={16} aria-hidden />
        </button>)}</div>
      </div>
    </div>
    <section className="si-box hm-queue" aria-label={lane.name}>
      <header className="hm-between"><h2>{lane.name}</h2><button type="button" className="si-button" onClick={bills}><BookOpen size={16} aria-hidden />Guest bills</button></header>
      {lane.count ? <div className="hm-worklist">
        {active === 0 && <>
          {unsent.slice(0, limit).map(row => <div key={row.id} className="hm-unsent" role="group" aria-label={`${row.guest}'s refund, not sent`}>
            <strong>{row.guest} · {peso(row.amount)}</strong><small>Refund not sent. Ask the system administrator to check delivery.</small></div>)}
          {online.slice(0, Math.max(0, limit - unsent.length)).map(row => line({ kind: "online", row }, row.guest, peso(row.amount),
            row.late ? "Paid after the room was released" : "Check online payment", row.late))}
          {returned.slice(0, Math.max(0, limit - unsent.length - online.length)).map(row => line({ kind: "record", row }, row.who, peso(row.amount), "Refund returned by Finance", true))}
        </>}
        {active === 1 && out.slice(0, limit).map(row => line({ kind: "record", row }, row.who, peso(row.amount),
          FINANCE_STATE[row.state] + " · " + (row.wait ? plural(row.wait, "day") : "Today")))}
        {active === 2 && waiting.slice(0, limit).map(row => line({ kind: "drawer", row }, row.who, offBy(row), hours(row), row.difference !== 0))}
        {active === 3 && <>
          {due.slice(0, limit).map(row => line({ kind: "bill", row }, row.guest, peso(row.due) + " due", [row.room && "Room " + row.room, stayText(row)].filter(Boolean).join(" · ")))}
          {extra.slice(0, Math.max(0, limit - due.length)).map(row => line({ kind: "bill", row }, row.guest, peso(row.credit) + " extra", "Paid more than the bill"))}
        </>}
        {lane.count > limit && <button className="si-button" type="button" onClick={() => show(limit + LIMIT)}>Show more · {lane.count - limit} left</button>}
      </div> : <div className="hm-clear"><CircleCheck size={23} aria-hidden /><p>All clear</p></div>}
    </section>
  </section>;
}

export function MoneyCommand({ money, live, onOpen, bills }: Props) {
  return <>
    <div className="hm-command">
      <MoneyTrend days={money.days} records={money.records} onOpen={row => onOpen({ kind: "day", row })} />
      <Priority money={money} onOpen={onOpen} live={live} />
    </div>
    <Flow money={money} onOpen={onOpen} bills={bills} />
  </>;
}
