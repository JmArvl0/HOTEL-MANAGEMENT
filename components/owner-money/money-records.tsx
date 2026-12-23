"use client";

import { useState, type ReactNode } from "react";
import { dateOf, hours, offBy, possessive } from "@/components/cash-review/review-dialog";
import { day as dayText, peso, placeOf, stayText } from "@/components/folios/folio-dialog";
import { Figure, plural } from "@/components/owner-money/money-parts";
import type { Opened } from "@/components/owner-money/haven-money";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { drawerTone } from "@/lib/cash-review";
import { folioTone, isDue } from "@/lib/folios";
import { methodName, words, type OwnerMoney } from "@/lib/owner-money";

const PAGE = 25;
type Kind = "bills" | "payments" | "drawers" | "checks" | "documents";
const KINDS: [Kind, string, string][] = [["bills", "Guest bills", "What each guest was charged and has paid"], ["payments", "Payments", "Saved payments never change. Fixes are added as new entries."], ["drawers", "Drawers", "What the cashier counted against what should be there"],
  ["checks", "Statement checks", "Your bank or card statement against what HAVEN recorded"], ["documents", "Receipts and copies", "Copies given to guests. Front Desk makes these."]];
type Line = { key: string; name: string; small: string; middle: string; value: ReactNode; tone?: string; find?: string; open?: Opened };

function linesOf(kind: Kind, { folios, payments, openDrawers, drawers, checks, documents }: OwnerMoney): Line[] {
  if (kind === "bills") return folios.map(folio => ({ key: folio.id, name: folio.guest, small: `${placeOf(folio)}. ${stayText(folio)}`, tone: folio.due && !isDue(folio) ? undefined : folioTone(folio), find: folio.reservationId, open: { kind: "bill", row: folio },
    middle: folio.closed ? "Cancelled bill" : folio.due ? isDue(folio) ? "To collect" : folio.missed ? "Arrival date passed, not checked in" : "Not due until arrival" : folio.credit ? "Paid extra" : "Paid in full", value: peso(folio.due || folio.credit) }));
  if (kind === "payments") return payments.map(row => ({ key: row.id, name: row.guest, small: [dateOf(row.at), row.booking && `booking ${row.booking}`].filter(Boolean).join(", "), find: row.reference,
    middle: [words(row.purpose), methodName(row.method), row.status !== "paid" && `not settled, ${words(row.status).toLowerCase()}`].filter(Boolean).join(", "), value: `${row.purpose === "refund" ? "-" : ""}${peso(row.amount)}` }));
  if (kind === "drawers") return [
    ...openDrawers.map((row): Line => ({ key: row.id, name: `${possessive(row.who)} drawer`, small: `Opened ${dateOf(row.openedAt)}`, middle: `Open now. ${peso(row.received)} received, ${peso(row.refunded)} refunded.`, value: "Not counted yet" })),
    ...drawers.map((row): Line => ({ key: row.id, name: `${possessive(row.who)} drawer`, small: hours(row), middle: row.reviewed ? "Reviewed" : "Waiting for the Manager", value: offBy(row), tone: drawerTone(row), open: { kind: "drawer", row } }))];
  if (kind === "checks") return checks.map(row => ({ key: row.id, name: methodName(row.method), small: `${dayText(row.start)} to ${dayText(row.end)}`, middle: row.difference ? row.note || "No note saved" : `Both show ${peso(row.expected)}`, value: row.difference ? `${peso(row.difference)} ${row.difference < 0 ? "less" : "more"}` : "No difference" }));
  return documents.map(row => ({ key: row.id, name: row.guest, small: `${row.receipt ? "Receipt" : "Bill copy"}, ${dateOf(row.at)}`, middle: row.number, value: <Figure value={row.amount} /> }));
}

export function MoneyRecords({ money, live, onOpen }: { money: OwnerMoney; live: boolean; onOpen: (next: Opened) => void }) {
  const [kind, setKind] = useState<Kind>("bills");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [, title, about] = KINDS.find(([key]) => key === kind)!, text = search.trim().toLowerCase(), all = linesOf(kind, money);
  const rows = text ? all.filter(row => [row.name, row.small, row.middle, row.find].join(" ").toLowerCase().includes(text)) : all;
  return <><div className="hs-tools"><div className="gv-pills" role="group" aria-label="Records">{KINDS.map(([key, name]) => <button key={key} aria-pressed={kind === key} onClick={() => { setKind(key); setSearch(""); setLimit(PAGE); }}>{name}</button>)}</div>
    <HavenSearchInput value={search} onValueChange={value => { setSearch(value); setLimit(PAGE); }} label="Search these records" placeholder="Search" /></div>
    <section className="si-box hs-list hr-list" aria-label={title}><header><div><h2>{title}</h2><p className="gv-muted">{about}</p></div>{kind === "checks" && live && <button className="si-button primary" onClick={() => onOpen({ kind: "check" })}>Check a statement</button>}</header>
      {kind === "payments" && all.length > 0 && <dl className="hm-figures"><div><dt>Received in all</dt><dd>{peso(money.totals.received)}</dd></div><div><dt>Refunded in all</dt><dd>{peso(money.totals.refunded)}</dd></div><div><dt>After refunds</dt><dd>{money.totals.net < 0 ? "-" : ""}{peso(money.totals.net)}</dd></div></dl>}
      {rows.length ? <><ul>{rows.slice(0, limit).map(row => { const open = row.open && (() => onOpen(row.open!)), name = <><strong>{row.name}</strong><small>{row.small}</small></>; return <li key={row.key} className="hr-row">{open ? <button className="gv-name hr-what" onClick={open}>{name}</button> : <div className="gv-name hm-what">{name}</div>}
        <span className="hr-why hc-note">{row.middle}</span><span className="hr-status hf-money" data-key={row.tone}><b>{row.value}</b></span>{open && <button className="si-button" aria-label={`Open ${row.name}, ${row.small}`} onClick={open}>Open</button>}</li>; })}</ul>
        {rows.length > limit && <button className="si-button hr-more" onClick={() => setLimit(count => count + PAGE)}>Show more, {rows.length - limit} left</button>}</>
        : <div className="si-empty"><h3>{text ? "Nothing matches your search" : "Nothing here yet"}</h3><p>{text ? `Searched ${plural(all.length, "record")}. Try another word.` : "Records appear here when there are any."}</p>{text && <button className="si-button gv-retry" onClick={() => setSearch("")}>Clear search</button>}</div>}</section></>;
}
