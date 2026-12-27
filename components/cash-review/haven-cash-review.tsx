"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, Rows3, RefreshCw } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { dateOf, hours, offBy, possessive, RefundSteps, ReviewDialog, stageName, Tile, type ReviewItem } from "@/components/cash-review/review-dialog";
import { peso } from "@/components/folios/folio-dialog";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { useRecords } from "@/components/ui/use-records";
import { addAmounts, cents, pesos, drawerTone, drawerWord, refundTone, STAGES, type CashReview, type Drawer, type LooseCash, type RefundStage, type RefundTrack, type ReviewDay } from "@/lib/cash-review";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "@/components/maintenance/haven-repairs.css";
import "@/components/folios/haven-folios.css";
import "./haven-cash-review.css";

const URL = "/api/manager/cash-review", PAGE = 25, ROW = 8, TABS = ["By day", "List"];
const DAYS: [ReviewDay, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["earlier", "Earlier"]];
const MARK: Record<RefundStage, string> = { back: "Back", unsent: "Unsent", sent: "Sent", accepted: "Accepted", paid: "Paid" };
type View = "waiting" | "drawers" | "refunds" | "cash";
const VIEWS: [View, string, string][] = [["waiting", "To review", "Short on the left · Over on the right"], ["drawers", "All drawers", "Last 60 days and all unreviewed drawers. Older reviews are in Cash & Shifts."], ["refunds", "Refunds", "Finance outcomes · View only"], ["cash", "No drawer", "Cash payments without a linked drawer"]];
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function Beam({ drawer, max }: { drawer: Drawer; max: number }) {
  const off = drawer.difference ?? 0;
  return <span className="hc-beam" data-key={drawerTone(drawer)} role="img" aria-label={offBy(drawer)}>{off !== 0 ? <i style={{ width: `${Math.abs(off) / max * 50}%`, [off < 0 ? "right" : "left"]: "50%" }} /> : drawer.difference === 0 && <em />}</span>;
}

/** Haven Cash Review: closed drawers to check, cash without a drawer and refunds on their way through Finance. */
export default function HavenCashReview({ search, setSearch }: { search: string; setSearch: (value: string) => void }) {
  const first = useRecords<CashReview>(URL, 0);
  const [fresh, setFresh] = useState<CashReview>();
  const [stale, setStale] = useState(false);
  const [view, setView] = useState(() => search.trim() ? 1 : 0);
  const [show, setShow] = useState<View>(() => search.trim() ? "drawers" : "waiting");
  const [limit, setLimit] = useState(PAGE);
  const [wide, setWide] = useState<string[]>([]);
  const [open, setOpen] = useState<{ kind: ReviewItem["kind"]; id: string }>();
  const [refreshing, setRefreshing] = useState(false);
  const desk = fresh ?? first.data;

  async function reread() {
    setRefreshing(true);
    try {
      const response = await fetchPublic(URL, { cache: "no-store" }), { data } = await readResponse(response);
      if (!response.ok || !data) throw new Error();
      setFresh(data); setStale(false);
    } catch { setStale(true); }
    finally { setRefreshing(false); }
  }
  async function save(item: ReviewItem, note: string) {
    if (!desk?.assigned || stale || refreshing || item.kind === "refund") throw new Error("Refresh to check your review access.");
    const [url, method, sent] = item.kind === "drawer" ? [`/api/accounting/cash-shifts/${item.row.id}`, "PATCH", { action: "reconcile", ...(note && { notes: note }) }]
      : ["/api/accounting/cash-exceptions", "POST", { paymentId: item.row.id, note, version: item.row.version }];
    const response = await fetchPublic(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent) });
    const body = await readResponse(response);
    if (!response.ok) { void reread(); throw new Error(body.error); }
    await reread();
    return item.kind === "drawer" ? "Drawer reviewed." : "Note saved.";
  }
  const head = <header className="si-title"><div><h1>Haven Cash Review</h1>{desk && !desk.assigned && <p className="gv-muted">View only · Reviews require a day-close Manager or Owner.</p>}</div>
    {desk && <div className="si-options"><SlidingRail active={String(view)} role="tablist" aria-label="View">{TABS.map((name, index) => <button key={name} role="tab" id={`hc-tab-${index}`} aria-controls="hc-panel" aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)}>{index ? <Rows3 size={16} aria-hidden /> : <CalendarDays size={16} aria-hidden />}{name}</button>)}</SlidingRail>
      <button className="si-button hc-refresh" aria-label="Refresh" title="Refresh" disabled={refreshing} onClick={() => void reread()}><RefreshCw size={16} aria-hidden /><span>Refresh</span></button></div>}</header>;
  if (!desk) return <section className="si-workspace gv hs hr hf hc" aria-label="Haven Cash Review">{head}{first.failed
    ? <div className="si-box si-empty" role="alert"><h3>Drawers and refunds could not be loaded</h3><p>No amounts are shown because they could not be checked. Nothing was changed.</p><button className="si-button gv-retry" onClick={first.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
    : <div role="status" aria-label="Loading drawers and refunds"><HavenSkeletonCard hasHeader /></div>}</section>;

  const { drawers, loose, refunds } = desk, waiting = drawers.filter(drawer => !drawer.reviewed), top = waiting[0], unnoted = loose.filter(cash => !cash.note);
  const canReview = desk.assigned && !stale && !refreshing;
  const short = waiting.reduce((sum, row) => sum + Math.min(0, cents(row.difference)), 0);
  const over = waiting.reduce((sum, row) => sum + Math.max(0, cents(row.difference)), 0);
  const missing = waiting.filter(row => row.difference === null).length;
  const back = refunds.filter(refund => refund.stage === "back"), pending = refunds.filter(refund => refund.stage !== "paid" && refund.stage !== "back"), text = search.trim().toLowerCase();
  const refundText = [back.length ? `${plural(back.length, "refund", "refunds")} came back from Finance.` : "", pending.length ? `${peso(addAmounts(pending))} in refunds is not paid yet.` : ""].filter(Boolean).join(" ");
  const see = (kind: ReviewItem["kind"], id: string) => () => setOpen({ kind, id });
  const drawerTile = (drawer: Drawer) => <Tile key={drawer.id} quiet={drawer.reviewed} tone={drawerTone(drawer)} mark={drawerWord(drawer)} name={drawer.who} value={drawer.difference ? peso(drawer.difference) : drawer.difference === 0 ? "No difference" : "Check the count"} about={`${dateOf(drawer.closedAt)}, ${drawer.reviewed ? "reviewed" : "needs review"}`} onOpen={see("drawer", drawer.id)} />;
  const cashTile = (cash: LooseCash) => <Tile key={cash.id} tone="warn" mark="Cash" name={cash.guest} value={peso(cash.amount)} about={`${dateOf(cash.at)}, needs a note`} onOpen={see("cash", cash.id)} />;
  const refundTile = (refund: RefundTrack) => <Tile key={refund.id} tone={refundTone(refund)} mark={MARK[refund.stage]} name={refund.guest} value={peso(refund.amount)} about={stageName(refund)} onOpen={see("refund", refund.id)} />;
  const group = (key: string, name: string, small: string, tiles: ReactNode[]) => { const shown = wide.includes(key) ? tiles : tiles.slice(0, ROW);
    return <li key={key}><div className="hr-floor"><strong>{name}</strong><small>{small}</small></div><div className="hc-items">{shown}{tiles.length > shown.length && <button className="si-button" onClick={() => setWide([...wide, key])}>Show {tiles.length - shown.length} more</button>}</div></li>; };
  const stages = STAGES.map(([stage, name]) => ({ stage, name, rows: refunds.filter(refund => refund.stage === stage && (stage !== "paid" || refund.recent)) })).filter(({ rows }) => rows.length);

  const found = (...words: string[]) => !text || words.join(" ").toLowerCase().includes(text);
  const biggest = Math.max(...drawers.map(drawer => Math.abs(drawer.difference ?? 0)), 1);
  const drawerRows = (show === "waiting" ? waiting : drawers).filter(drawer => found(drawer.who, drawer.id, dateOf(drawer.closedAt)));
  const line = (key: string, name: string, small: string, middle: ReactNode, value: string, state: string, tone: string | undefined, onOpen: () => void) => <li key={key} className="hr-row">
    <button className="gv-name hr-what" onClick={onOpen}><strong>{name}</strong><small>{small}</small></button><span className="hr-why">{middle}</span>
    <span className="hr-status hf-money" data-key={tone}><b>{value}</b><small>{state}</small></span><button className="si-button" aria-label={`Open ${name}, ${value}`} onClick={onOpen}>Open</button></li>;
  const rows = show === "refunds" ? refunds.filter(refund => found(refund.guest, refund.booking)).map(refund => line(refund.id, refund.guest, `Booking ${refund.booking}`, <RefundSteps refund={refund} />, peso(refund.amount), stageName(refund), refundTone(refund), see("refund", refund.id)))
    : show === "cash" ? loose.filter(cash => found(cash.guest, cash.booking, cash.reference)).map(cash => line(cash.id, cash.guest, `${dateOf(cash.at)}, booking ${cash.booking}`, <span className="hc-note">{cash.note || "No note yet"}</span>, peso(cash.amount), cash.note ? "Note saved" : "Needs a note", undefined, see("cash", cash.id)))
      : drawerRows.map(drawer => line(drawer.id, drawer.who, hours(drawer), <Beam drawer={drawer} max={biggest} />, offBy(drawer), drawer.reviewed ? "Reviewed" : "Needs review", drawerTone(drawer), see("drawer", drawer.id)));
  const count = { waiting: waiting.length, drawers: drawers.length, refunds: refunds.length, cash: loose.length }, [, title, hint] = VIEWS.find(([key]) => key === show)!;
  const item = open && ([...drawers.map(row => ({ kind: "drawer", row })), ...loose.map(row => ({ kind: "cash", row })), ...refunds.map(row => ({ kind: "refund", row }))] as ReviewItem[]).find(({ kind, row }) => kind === open.kind && row.id === open.id);

  return <section className="si-workspace gv hs hr hf hc" aria-label="Haven Cash Review">{head}
    <div className="hs-panel">
      {stale && <div className="si-box hs-cleared" role="alert"><p><strong>The latest amounts could not be loaded</strong> Reviews are paused until you refresh.</p><button className="si-button" disabled={refreshing} onClick={() => void reread()}><RefreshCw size={15} aria-hidden />Try again</button></div>}
      <section className="hc-brief" aria-label="Look at this first">
        <div>{top ? <>
          <p className="hc-caption">{plural(waiting.length, "drawer", "drawers")} to review{missing > 0 && ` · ${missing} without a saved count`}</p>
          <h2>{possessive(top.who)} drawer {top.difference === null ? "has no saved count" : top.difference ? `is ${offBy(top)}` : "matched and needs a last look"}</h2>
        </> : <h2>Every closed drawer is reviewed</h2>}
        {refundText && <p>{refundText}</p>}</div>
        {top && <>
          {missing < waiting.length && <dl aria-label="Unreviewed drawers with counts">
            <div><dt>Short</dt><dd>{peso(pesos(short))}</dd></div><div><dt>Over</dt><dd>{peso(pesos(over))}</dd></div>
          </dl>}
          <button className="si-button" onClick={see("drawer", top.id)}>{canReview ? "Review drawer" : "Open drawer"}<ArrowRight size={16} aria-hidden /></button>
        </>}
      </section>
      <div className="hs-panel" id="hc-panel" role="tabpanel" aria-labelledby={`hc-tab-${view}`}>
        {view === 0 ? <><section className="si-box hr-map hf-map" aria-label="Drawers"><header><h2>Drawers</h2></header>
          <ul>{DAYS.map(([day, name]) => { const list = drawers.filter(drawer => drawer.day === day && (!drawer.reviewed || drawer.recent)), left = list.filter(drawer => !drawer.reviewed).length;
            return group(day, name, left ? `${left} to review` : list.length ? "All reviewed" : "No closed drawers", list.map(drawerTile)); })}
            {unnoted.length > 0 && group("cash", "Cash with no drawer", plural(unnoted.length, "needs a note", "need a note"), unnoted.map(cashTile))}</ul>
          </section>
        <section className="si-box hr-map hf-map" aria-label="Refunds"><header><h2>Refunds</h2><p className="gv-muted">Finance outcomes · View only</p></header>
          {stages.length ? <ul>{stages.map(({ stage, name, rows }) => group(stage, stage === "paid" ? "Paid this week" : name, peso(addAmounts(rows)), rows.map(refundTile)))}</ul> : <div className="si-empty"><h3>No refunds to follow</h3><p>Paid refunds stay in the List tab.</p></div>}</section></>
          : <><div className="hc-tools"><SlidingRail active={show} role="group" aria-label="Show only">{VIEWS.map(([key, name]) => <button key={key} aria-pressed={show === key} onClick={() => { setShow(key); setLimit(PAGE); }}>{name}<b>{count[key]}</b></button>)}</SlidingRail>
            <HavenSearchInput value={search} onValueChange={value => { setSearch(value); setLimit(PAGE); }} label="Find a drawer, refund or payment" placeholder={show === "refunds" || show === "cash" ? "Guest or booking" : "Cashier or date"} /></div>
          <section className="si-box hs-list hr-list" aria-label={title}><header><h2>{title}</h2><p className="gv-muted">{hint}</p></header>
            {rows.length ? <><ul>{rows.slice(0, limit)}</ul>{rows.length > limit && <button className="si-button hr-more" onClick={() => setLimit(value => value + PAGE)}>Show more, {rows.length - limit} left</button>}</>
              : <div className="si-empty"><h3>{text ? "Nothing matches" : show === "waiting" ? "Every closed drawer is reviewed" : "Nothing here yet"}</h3><p>{text ? "Try another name, or another group." : show === "waiting" ? "New drawers appear here after the cashier closes them." : "Records appear here when there are any."}</p>{text && <button className="si-button gv-retry" onClick={() => setSearch("")}>Clear search</button>}</div>}</section></>}
      </div>
    </div>
    {item && <ReviewDialog key={`${item.kind}-${item.row.id}`} item={item} canReview={canReview} save={save}
      readOnly={refreshing ? "Refreshing records…" : stale ? "Refresh before reviewing this record." : undefined} retry={stale && !refreshing ? reread : undefined}
      next={canReview && item.kind === "drawer" && top && top.id !== item.row.id ? see("drawer", top.id) : undefined} onClose={() => setOpen(undefined)} />}
  </section>;
}
