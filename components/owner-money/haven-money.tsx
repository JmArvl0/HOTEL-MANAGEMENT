"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { ArrowRight, BookOpen, CircleCheck, Clock, Files, RefreshCw, SlidersHorizontal } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { ReviewDialog, Tile } from "@/components/cash-review/review-dialog";
import { DrawerTile } from "@/components/cash-review/drawer-split";
import { correctionSummary, day as dayText, FolioDialog, peso, stayText } from "@/components/folios/folio-dialog";
import { hotelRequest, useHotelResource } from "@/components/manager/hotel-operations-client";
import { DayDialog, FeeDialog, FinanceDialog, LimitDialog, OnlineDialog, StatementDialog, type Send } from "@/components/owner-money/money-dialogs";
import { Figure, plural, weekday } from "@/components/owner-money/money-parts";
import { MoneyRecords } from "@/components/owner-money/money-records";
import { MoneyRules } from "@/components/owner-money/money-rules";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import type { Drawer } from "@/lib/cash-review";
import { addUp, isDue, type Folio } from "@/lib/folios";
import type { HotelFee } from "@/lib/hotel-operations";
import { addUpMoney, extraPaid, FINANCE_STATE, withFinance, type FinanceRecord, type MoneyDay, type OnlineCheck, type OwnerMoney } from "@/lib/owner-money";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "@/components/maintenance/haven-repairs.css";
import "@/components/folios/haven-folios.css";
import "@/components/cash-review/haven-cash-review.css";
import "./haven-money.css";

const TABS = [["Now", Clock], ["Records", Files], ["Rules", SlidersHorizontal]] as const, ROW = 8, DAYS = 7;
export type Opened = { kind: "record"; row: FinanceRecord; from?: MoneyDay } | { kind: "online"; row: OnlineCheck } | { kind: "drawer"; row: Drawer } | { kind: "bill"; row: Folio } | { kind: "day"; row: MoneyDay } | { kind: "fee"; row?: HotelFee } | { kind: "limit" } | { kind: "check" };
const lateText = (item: OnlineCheck) => item.late ? `${item.guest} paid ${peso(item.amount)} after the room was released` : `${item.guest}'s ${peso(item.amount)} checkout may not have finished`;

function lead({ online, records }: OwnerMoney, live: boolean) {
  const out = records.filter(withFinance), back = records.filter(record => record.kind === "refund" && record.state === "back"), first = online[0], slow = out[0], returned = back[0];
  const more = [back.length && `${plural(back.length, "refund")} came back from Finance.`, out.length && `${plural(out.length, "refund")} ${out.length === 1 ? "is" : "are"} still with Finance.`].filter(Boolean).join(" ") || "No refund is waiting.";
  if (first) return { mark: first.late ? "Late" : "Check", title: lateText(first), more, action: live ? "Check payment" : "Open payment", open: { kind: "online", row: first } as Opened };
  if (slow) return { mark: slow.wait ? `${slow.wait}d` : "New", title: slow.wait ? `${slow.who}'s ${peso(slow.amount)} refund has waited the longest` : `${slow.who}'s ${peso(slow.amount)} refund went to Finance today`, more, action: live ? "Record Finance's answer" : "Open refund", open: { kind: "record", row: slow } as Opened };
  if (returned) return { mark: "Back", title: `${returned.who}'s ${peso(returned.amount)} refund came back`, more, action: live ? "Send it again" : "See why", open: { kind: "record", row: returned } as Opened };
}

/** How many of a day's records Finance has answered. */
function Answered({ records }: { records: FinanceRecord[] }) {
  const back = records.filter(record => record.state === "back").length, done = records.filter(record => record.state !== "sent").length;
  if (!records.length) return <small>No Finance records</small>;
  return <><span className="hm-pips" aria-hidden="true">{[...records].sort((a, b) => Number(a.state === "sent") - Number(b.state === "sent")).map(record => <i key={record.id} data-key={record.state === "sent" ? undefined : record.state === "back" ? "bad" : "held"} />)}</span>
    <small>{back ? `${plural(back, "record")} came back` : done === records.length ? "All answered" : `${done} of ${records.length} answered`}</small></>;
}

function Now({ money, live, onOpen, bills }: { money: OwnerMoney; live: boolean; onOpen: (next: Opened) => void; bills: () => void }) {
  const [wide, setWide] = useState<string[]>([]);
  const [shownDays, setShownDays] = useState(DAYS);
  const { online, records, unsent, drawers, folios, days } = money, top = lead(money, live);
  const back = records.filter(record => record.kind === "refund" && record.state === "back"), out = records.filter(withFinance), waiting = drawers.filter(drawer => !drawer.reviewed), due = folios.filter(isDue), extra = extraPaid(folios, records);
  const mine = online.length + back.length + unsent.length;
  const group = (name: string, small: string, tiles: ReactNode[], none: string) => { const shown = wide.includes(name) ? tiles : tiles.slice(0, ROW);
    return <li><div className="hr-floor"><strong>{name}</strong><small>{small}</small></div>{tiles.length ? <div className="hc-items">{shown}{tiles.length > shown.length && <button className="si-button" onClick={() => setWide([...wide, name])}>Show {tiles.length - shown.length} more</button>}</div> : <p className="gv-muted">{none}</p>}</li>; };
  return <>
    <section className="hc-brief" aria-label="Look at this first">
      <div>{top ? <><p className="hc-caption">{top.open.kind === "online" ? "Online payment" : "Finance"} · {top.mark}</p><h2>{top.title}</h2><p>{top.more}</p></>
        : <h2>{unsent.length ? `${plural(unsent.length, "refund")} did not reach Finance` : <><CircleCheck size={19} aria-hidden /> Nothing needs you right now</>}</h2>}</div>
      {top && <button className="si-button" onClick={() => onOpen(top.open)}>{top.action}<ArrowRight size={16} aria-hidden /></button>}
    </section>
    <section className="si-box hr-map hf-map" aria-label="Who has it now"><header><h2>Who has it now</h2>
      <button className="si-button" onClick={bills}><BookOpen size={16} aria-hidden />Guest bills<ArrowRight size={15} aria-hidden /></button></header><ul>
      {group("You", mine ? `${mine} to look at` : "All done", [
        ...online.map(item => <Tile key={item.id} tone={item.late ? "bad" : "warn"} mark={item.late ? "Late" : "Check"} name={item.guest} value={peso(item.amount)} about={lateText(item)} onOpen={() => onOpen({ kind: "online", row: item })} />),
        ...back.map(record => <Tile key={record.id} tone="bad" mark="Back" name={record.who} value={peso(record.amount)} about={FINANCE_STATE.back} onOpen={() => onOpen({ kind: "record", row: record })} />),
        ...unsent.map(refund => <div key={refund.id} className="hm-unsent" role="group" aria-label={`${refund.guest}'s refund, not sent`}><strong>{refund.guest}, {peso(refund.amount)}</strong><span>This refund never reached Finance. Ask the system administrator to check it.</span></div>),
      ], "Nothing is waiting for you.")}
      {group("Finance", out.length ? `${peso(addUpMoney(out))} in refunds` : "Nothing waiting", out.map(record => <Tile key={record.id} tone="held" mark={record.wait ? `${record.wait}d` : "New"} name={record.who} value={peso(record.amount)} about={`${FINANCE_STATE[record.state]}, ${record.wait ? `waiting ${plural(record.wait, "day")}` : "sent today"}`} onOpen={() => onOpen({ kind: "record", row: record })} />), "Finance has answered every refund.")}
      {group("Day-close Manager", waiting.length ? `${plural(waiting.length, "drawer")} to review` : "All reviewed", waiting.map(drawer => <DrawerTile key={drawer.id} row={drawer} onOpen={() => onOpen({ kind: "drawer", row: drawer })} />), "Every closed drawer is reviewed.")}
      {group("Guests", due.length ? `${peso(addUp(due, "due"))} to collect` : "Nothing to collect", [
        ...due.map(folio => <Tile key={folio.id} tone="warn" mark={folio.room ?? "–"} name={folio.guest} value={peso(folio.due)} about={`still owes, ${stayText(folio)}`} onOpen={() => onOpen({ kind: "bill", row: folio })} />),
        ...extra.map(folio => <Tile key={folio.id} tone="held" mark={folio.room ?? "–"} name={folio.guest} value={`${peso(folio.credit)} extra`} about="paid more than the bill" onOpen={() => onOpen({ kind: "bill", row: folio })} />),
      ], "No guest here or gone owes anything.")}
    </ul></section>
    <section className="si-box hs-list hr-list" aria-label="Closed days"><header><h2>Closed days</h2><p className="gv-muted">Closing totals and Finance responses</p></header>
      {days.length ? <><ul>{days.slice(0, shownDays).map(row => <li key={row.date} className="hr-row hm-day"><button className="gv-name hr-what" onClick={() => onOpen({ kind: "day", row })}><strong>{weekday(row.date)}</strong><small>{dayText(row.date)}</small></button>
        <span className="hm-sum"><small>Received</small><b><Figure value={row.received} /></b></span><span className="hm-sum"><small>Refunded</small><b><Figure value={row.refunded} /></b></span><span className="hm-heard"><Answered records={records.filter(record => record.day === row.date)} /></span>
        <button className="si-button" aria-label={`Open ${weekday(row.date)}, ${dayText(row.date)}`} onClick={() => onOpen({ kind: "day", row })}>Open</button></li>)}</ul>{days.length > shownDays && <button className="si-button hr-more" onClick={() => setShownDays(count => count + 25)}>Show more days</button>}</>
        : <div className="si-empty"><h3>No closed days yet</h3><p>A day appears here after the Manager closes it in Day close.</p></div>}</section></>;
}

/** Haven Money: who has each open amount, what every record says and the Owner's money rules. */
export default function HavenMoney({ startAtRules = false }: { startAtRules?: boolean }) {
  const { data: money, error, loading, refresh } = useHotelResource<OwnerMoney>("/api/owner/money");
  const [view, setView] = useState(startAtRules ? 2 : 0);
  // A dialog keeps the state it opened with, so a failed refresh never removes what is being typed.
  const [opened, setOpened] = useState<{ item: Opened; live: boolean }>();
  const live = Boolean(money) && !error && !loading, close = () => setOpened(undefined), open = (item: Opened) => setOpened({ item, live });
  const item = opened?.item;
  // Failed saves keep their entries and idempotency key. Recheck the affected record
  // before a retry if the subsequent refresh also failed.
  const send: Send = async (url, body, method) => {
    if (loading || !money) throw new Error("Wait for the latest records.");
    try {
      const current = error ? await hotelRequest<OwnerMoney>("/api/owner/money") : money;
      if ((item?.kind === "record" && !current.records.some(row => row.id === item.row.id && row.state === item.row.state))
        || (item?.kind === "online" && !current.online.some(row => row.id === item.row.id))
        || (item?.kind === "drawer" && !current.drawers.some(row => row.id === item.row.id && !row.reviewed))
        || (item?.kind === "fee" && item.row && !current.fees.some(row => row.code === item.row!.code && row.version === item.row!.version))) {
        throw new Error("This record changed. Reopen it to see the latest details.");
      }
      return await hotelRequest(url, body, method);
    }
    finally { await refresh(); }
  };
  const saveBill: ComponentProps<typeof FolioDialog>["save"] = async (folio, request, idempotencyKey) => {
    if (!live || !money?.folios.some(row => row.id === folio.id && row.reservationId === folio.reservationId)) throw new Error("Refresh to enable corrections.");
    const saved = await send<{ folioBalance?: number; folioCredit?: number }>(request.url, { ...request.body, idempotencyKey });
    return correctionSummary(saved);
  };
  const head = <header className="si-title"><div><h1>Haven Money</h1></div>
    {money && <div className="si-options"><SlidingRail active={String(view)} role="tablist" aria-label="View">{TABS.map(([name, Icon], index) => <button key={name} role="tab" id={`hm-tab-${index}`} aria-controls="hm-panel" aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)}><Icon size={16} aria-hidden />{name}</button>)}</SlidingRail>
      <button className="si-button hc-refresh" aria-label="Refresh" title="Refresh" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} aria-hidden /><span>Refresh</span></button></div>}</header>;
  if (!money) return <section className="si-workspace gv hs hr hf hc hm" aria-label="Haven Money">{head}{error && !loading
    ? <div className="si-box si-empty" role="alert"><h3>Money records could not be loaded</h3><p>No amounts are shown because they could not be checked. Nothing was changed.</p><button className="si-button gv-retry" onClick={() => void refresh()}><RefreshCw size={15} aria-hidden />Try again</button></div>
    : <div role="status" aria-label="Loading money records"><HavenSkeletonCard hasHeader /></div>}</section>;

  const can = Boolean(opened?.live), latest = <T extends { id: string }>(rows: T[], row: T) => rows.find(other => other.id === row.id) ?? row;
  const nextDrawer = money.drawers.find(drawer => !drawer.reviewed), readOnly = "Changes are off until HAVEN loads the latest records.";
  const retryRead = error ? { refresh, loading } : undefined;
  return <section className="si-workspace gv hs hr hf hc hm" aria-label="Haven Money">{head}
    <div className="hs-panel" id="hm-panel" role="tabpanel" aria-labelledby={`hm-tab-${view}`}>
      {error && <div className="si-box hs-cleared" role="alert"><p><strong>The latest update did not load.</strong> These are the records from {new Date(money.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })}. You can read them, but changes are off until HAVEN checks again.</p><button className="si-button" disabled={loading} onClick={() => void refresh()}><RefreshCw size={15} aria-hidden />Check again</button></div>}
      {view === 0 ? <Now money={money} live={live} onOpen={open} bills={() => { setView(1); document.getElementById("hm-tab-1")?.focus(); }} /> : view === 1 ? <MoneyRecords money={money} live={live} onOpen={open} saveBill={saveBill} retryRead={retryRead} /> : <MoneyRules money={money} live={live} onOpen={open} />}
    </div>
    {item?.kind === "record" && <FinanceDialog key={item.row.id} record={latest(money.records, item.row)} live={can} send={send} onClose={close} back={item.from && { name: "Back to the day", go: () => open({ kind: "day", row: item.from! }) }} />}
    {item?.kind === "online" && <OnlineDialog key={item.row.id} item={item.row} waiting={money.online.some(other => other.id === item.row.id)} live={can} send={send} onClose={close} />}
    {item?.kind === "day" && <DayDialog key={item.row.date} day={item.row} records={money.records.filter(record => record.day === item.row.date)} live={can} onOpen={row => open({ kind: "record", row, from: item.row })} onClose={close} />}
    {item?.kind === "drawer" && <ReviewDialog key={item.row.id} item={{ kind: "drawer", row: latest(money.drawers, item.row) }} canReview={live && money.drawers.some(row => row.id === item.row.id)} readOnly={readOnly}
      retry={error && !loading ? () => void refresh() : undefined}
      next={nextDrawer && nextDrawer.id !== item.row.id && live ? () => open({ kind: "drawer", row: nextDrawer }) : undefined} onClose={close}
      save={async (_, notes) => { await send(`/api/accounting/cash-shifts/${item.row.id}`, { action: "reconcile", ...(notes && { notes }) }, "PATCH"); return "Drawer reviewed."; }} />}
    {item?.kind === "bill" && <FolioDialog key={item.row.id} folio={latest(money.folios, item.row)} stay={stayText(latest(money.folios, item.row))} limit={Infinity}
      canFix={can && live && money.folios.some(row => row.id === item.row.id)} readOnly={readOnly} onClose={close} save={saveBill} retryRead={retryRead} />}
    {item?.kind === "check" && <StatementDialog today={money.today} send={send} onClose={close} />}
    {item?.kind === "limit" && <LimitDialog limit={money.limit} send={send} onClose={close} />}
    {item?.kind === "fee" && <FeeDialog key={item.row?.code ?? "new"} fee={item.row && (money.fees.find(fee => fee.code === item.row!.code) ?? item.row)} fees={money.fees} send={send} onClose={close} />}
  </section>;
}
