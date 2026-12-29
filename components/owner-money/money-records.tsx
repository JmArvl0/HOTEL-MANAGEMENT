"use client";

import { Fragment, useState, type ComponentProps, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, BookOpen, ChevronRight, FileCheck2, LockKeyhole, LockKeyholeOpen, Receipt, Wallet, WalletCards, X } from "lucide-react";
import { cashValue, dateOf, DrawerBreakdown, hours, offBy, possessive } from "@/components/cash-review/review-dialog";
import { NextDrawer } from "@/components/cash-review/drawer-split";
import { BillingDesk } from "@/components/folios/billing-desk";
import { day as dayText, peso } from "@/components/folios/folio-dialog";
import { Figure, plural } from "@/components/owner-money/money-parts";
import type { Opened } from "@/components/owner-money/haven-money";
import { CashCove } from "@/components/ui/cash-cove";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { cents, drawerTone, pesos } from "@/lib/cash-review";
import { methodName, words, type OpenDrawer, type OwnerMoney } from "@/lib/owner-money";

const PAGE = 25;
const KINDS = [
  ["bills", "Guest bills", BookOpen], ["payments", "Payments", WalletCards], ["drawers", "Drawers", Wallet],
  ["checks", "Statement checks", FileCheck2], ["documents", "Receipts and copies", Receipt],
] as const;
type Kind = typeof KINDS[number][0];
type Line = {
  key: string; name: string; small: string; middle: string; value: ReactNode; tone?: string;
  details?: [string, string][]; open?: Opened; booking?: string;
};
const stamp = (at: string) => new Date(at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const expectedCash = (row: OpenDrawer) => cashValue(pesos(cents(row.opening) + cents(row.received) - cents(row.refunded)));
const DRAWER_FILTERS = ["All", "Open", "Needs review", "Reviewed"] as const;

function OpenShift({ row, onOpen }: { row?: OpenDrawer; onOpen: (id: string) => void }) {
  if (!row) return <div className="hc-cash">
    <div className="hc-cash-face">
      <CashCove className="hc-cove" />
      <h2><LockKeyhole size={21} aria-hidden /> No open drawer</h2>
    </div>
  </div>;
  return <div className="hc-cash">
    <div className="hc-cash-face">
      <CashCove className="hc-cove" />
      <div className="hc-operator"><span><LockKeyholeOpen size={14} aria-hidden />Drawer open</span>{row.who}</div>
      <h2>Expected cash<strong>{expectedCash(row)}</strong></h2>
    </div>
    <DrawerBreakdown row={row} />
    <button className="si-button" onClick={() => onOpen(row.id)}>Shift details<ArrowUpRight size={16} aria-hidden /></button>
  </div>;
}

function linesOf(kind: Exclude<Kind, "bills">, { payments, openDrawers, drawers, checks, documents }: OwnerMoney): Line[] {
  if (kind === "payments") return payments.map(row => ({
    key: row.id, name: row.guest, small: [dateOf(row.at), methodName(row.method), words(row.purpose)].join(" · "), booking: row.booking,
    middle: row.status === "paid" ? "Paid" : `Not settled · ${words(row.status)}`,
    tone: row.status !== "paid" ? "warn" : row.purpose === "refund" ? "held" : "ok",
    value: `${row.purpose === "refund" ? "−" : ""}${peso(row.amount)}`,
    details: [["Booking", row.booking || "Not saved"], ["Recorded", stamp(row.at)], ["Reference", row.reference || "Not saved"], ["Payment ID", row.id]],
  }));
  if (kind === "drawers") return [
    ...openDrawers.map((row): Line => ({ key: row.id, name: `${possessive(row.who)} drawer`, small: `Opened ${stamp(row.openedAt)}`,
      middle: "Open", value: `${expectedCash(row)} expected`,
      details: [["Opened", stamp(row.openedAt)], ["Opening cash", peso(row.opening)], ["Cash received", peso(row.received)], ["Refunded", peso(row.refunded)]] })),
    ...drawers.map((row): Line => ({ key: row.id, name: `${possessive(row.who)} drawer`, small: hours(row), middle: row.reviewed ? "Reviewed" : "Needs review",
      value: offBy(row), tone: drawerTone(row), open: { kind: "drawer", row } })),
  ];
  if (kind === "checks") return checks.map(row => ({
    key: row.id, name: methodName(row.method), small: `${dayText(row.start)} – ${dayText(row.end)}`, middle: row.difference ? "Difference" : "Totals match",
    value: row.difference ? `${peso(row.difference)} ${row.difference < 0 ? "less" : "more"}` : peso(row.expected), tone: row.difference ? "warn" : "ok",
    details: [["Haven", peso(row.expected)], ["Statement", peso(row.settled)], ["Note", row.note || "Not saved"]],
  }));
  return documents.map(row => ({
    key: row.id, name: row.guest, small: dateOf(row.at),
    middle: row.receipt ? "Receipt" : "Bill copy", value: <Figure value={row.amount} />, details: [["Number", row.number], ["Issued", stamp(row.at)], ["Document ID", row.id]],
  }));
}

type Props = { money: OwnerMoney; live: boolean; onOpen: (next: Opened) => void; saveBill: ComponentProps<typeof BillingDesk>["save"]; retryRead?: ComponentProps<typeof BillingDesk>["retryRead"] };

export function MoneyRecords({ money, live, onOpen, saveBill, retryRead }: Props) {
  const [kind, setKind] = useState<Kind>("bills");
  const [search, setSearch] = useState("");
  const [booking, setBooking] = useState("");
  const [expanded, setExpanded] = useState("");
  const [status, setStatus] = useState<typeof DRAWER_FILTERS[number]>("All");
  const [limit, setLimit] = useState(PAGE);
  function filter(value: string) { setSearch(value); setLimit(PAGE); setExpanded(""); }
  function select(key: Kind, booking = "") { setKind(key); setBooking(booking); setStatus("All"); filter(""); }
  const rail = <SlidingRail scrollControls active={kind} role="group" aria-label="Records">
    {KINDS.map(([key, name, Icon]) => <button key={key} aria-pressed={kind === key} onClick={() => { if (kind !== key) select(key); }}>
      <Icon size={16} aria-hidden />{name}
    </button>)}
  </SlidingRail>;
  if (kind === "bills") return <>{rail}<BillingDesk folios={money.folios} canFix={live} limit={Infinity} save={saveBill} retryRead={retryRead}
    readOnly="Refresh to enable corrections." onOpen={row => onOpen({ kind: "bill", row })}
    onPayments={folio => select("payments", folio.confirmation || folio.reservationId)} /></>;

  const [, title, Icon] = KINDS.find(([key]) => key === kind)!;
  const openDrawer = kind === "drawers" && money.openDrawers.find(row => row.id === expanded);
  const text = search.trim().toLowerCase(), all = linesOf(kind, money).filter(row => (!booking || row.booking === booking) && (status === "All" || row.middle === status));
  const rows = text ? all.filter(row => [row.name, row.small, row.middle, row.key, ...row.details?.map(([, value]) => value) ?? []].join(" ").toLowerCase().includes(text)) : all;
  const visible = rows.slice(0, limit);
  const selected = kind === "drawers" ? undefined : visible.find(row => row.key === expanded) ?? visible[0];
  return <>{rail}
    {kind === "drawers" && <section className="hc-split" aria-label="Cash drawers">
      <OpenShift row={money.openDrawers[0]} onOpen={setExpanded} />
      <NextDrawer drawer={money.drawers[0]} canReview={live} onOpen={row => onOpen({ kind: "drawer", row })} />
    </section>}
    {kind === "payments" && <dl className="hm-figures hm-ledger" aria-label="All payments, before filters">
      <div><dt>All receipts</dt><dd>{peso(money.totals.received)}</dd></div>
      <div><dt>All refunds</dt><dd>{peso(money.totals.refunded)}</dd></div>
      <div><dt>Net received</dt><dd>{money.totals.net < 0 ? "−" : ""}{peso(money.totals.net)}</dd></div>
    </dl>}
    <div className="hc-tools hm-tools">
      {kind === "drawers" && <SlidingRail active={status} role="group" aria-label="Drawer status">
        {DRAWER_FILTERS.map(option => <button key={option} aria-pressed={status === option} onClick={() => { setStatus(option); filter(search); }}>{option}</button>)}
      </SlidingRail>}
      <HavenSearchInput value={search} onValueChange={filter} label="Search these records" placeholder={kind === "payments" ? "Guest, booking or reference" : kind === "drawers" ? "Cashier, date or shift ID" : "Search records"} />
      {booking && <button className="si-button" aria-label={`Clear booking ${booking}`} onClick={() => { setBooking(""); filter(search); }}>{booking}<X size={14} aria-hidden /></button>}
      <span className={kind === "drawers" ? "sr-only" : "gv-muted"} role="status">{plural(rows.length, "record")}</span>
      {kind === "checks" && live && <button className="si-button primary" onClick={() => onOpen({ kind: "check" })}>Check a statement</button>}
    </div>
    <section className="hm-records" aria-label={title}>
      {rows.length ? <><div className="hm-lines" data-split={!!selected}>
        {visible.map(row => {
          const inspect = selected === row;
          return <Fragment key={row.key}>
            <button className="hm-entry" type="button" aria-pressed={selected ? inspect : undefined}
              aria-haspopup={kind === "drawers" ? "dialog" : undefined}
              onClick={() => row.open ? onOpen(row.open) : setExpanded(row.key)}>
              <span className="hm-icon" data-tone={row.tone}><Icon size={17} aria-hidden /></span>
              <span><strong>{row.name}</strong><small>{row.small}</small></span>
              <span className="hm-state" data-tone={row.tone}>{row.middle}</span>
              <b>{row.value}</b>
              {kind === "drawers" ? <ArrowRight size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
            </button>
            {inspect && <section className="si-box hm-detail" aria-label="Selected record" aria-live="polite"
              style={{ gridRow: "1 / span " + visible.length }}>
              <div className="hm-between"><span className="hm-icon"><Icon size={18} aria-hidden /></span>
                <span className="hm-state" data-tone={row.tone}>{row.middle}</span></div>
              <div><h2>{row.name}</h2><p className="hm-muted">{row.small}</p></div>
              <strong className="hm-figure">{row.value}</strong>
              <dl>{row.details?.map(([label, value]) =>
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            </section>}
          </Fragment>;
        })}
      </div>
        {rows.length > limit && <button className="si-button hr-more" onClick={() => setLimit(count => count + PAGE)}>Show more, {rows.length - limit} left</button>}</>
        : <div className="si-empty"><h3>{text ? "Nothing matches your search" : booking ? "No payments for this booking" : status !== "All" ? "No drawers with this status" : "No records yet"}</h3>
          {text && <button className="si-button gv-retry" onClick={() => filter("")}>Clear search</button>}
          {status !== "All" && <button className="si-button gv-retry" onClick={() => { setStatus("All"); filter(""); }}>Show all drawers</button>}
        </div>}
    </section>
    {openDrawer && <Modal isOpen onClose={() => setExpanded("")} title={`${possessive(openDrawer.who)} drawer`}
      description={`Opened ${stamp(openDrawer.openedAt)}`} className="staff-task-dialog hs-dialog hc-dialog hm-dialog">
      <div className="hs-form hc-form">
        <dl className="hc-comparison"><div><dt>Expected cash</dt><dd>{expectedCash(openDrawer)}</dd></div></dl>
        <DrawerBreakdown row={openDrawer} />
        <p className="hc-unchanged">Shift ID · {openDrawer.id}</p>
      </div>
    </Modal>}
  </>;
}
