"use client";

import { useState, type KeyboardEvent } from "react";
import { RefreshCw } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { useRecords } from "@/components/ui/use-records";
import { FolioDialog, fixTitle, PayBar, peso, signedPeso, standing } from "@/components/folios/folio-dialog";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { addUp, folioTone, isDue, isSettled, type Folio, type FolioDesk, type FolioWhen } from "@/lib/folios";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "@/components/maintenance/haven-repairs.css";
import "./haven-folios.css";

const URL = "/api/manager/folios", PAGE = 25, ROW = 12, TABS = ["Departures", "List"];
const GROUPS: [FolioWhen, string][] = [["left", "Already left"], ["today", "Leaves today"], ["tomorrow", "Leaves tomorrow"], ["later", "Staying longer"], ["closed", "Cancelled or no-show"]];
const VIEWS: [string, string, (folio: Folio) => boolean][] = [["due", "Balance due", isDue], ["credit", "Guest credit", folio => folio.credit > 0], ["upcoming", "Not arrived", folio => folio.when === "upcoming"], ["fixed", "Corrected", folio => folio.fixes.length > 0],
  ["settled", "Settled", folio => isSettled(folio) && !folio.closed && folio.when !== "upcoming"], ["all", "All", () => true]];
const day = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00Z` : value).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: value.length === 10 ? "UTC" : "Asia/Manila" });
const placeOf = (folio: Folio) => folio.room ? `Room ${folio.room}` : "No room yet";

function stayText(folio: Folio) {
  if (!folio.stay) return "Stay details not found";
  const { status, checkIn, checkOut } = folio.stay;
  if (status === "checked_out") return `Left, booked ${day(checkIn)} to ${day(checkOut)}`;
  if (status === "cancelled") return "Cancelled booking";
  if (status === "no_show") return `Did not arrive on ${day(checkIn)}`;
  if (folio.when === "upcoming") return `Arrives ${day(checkIn)}, leaves ${day(checkOut)}`;
  return folio.overstay ? `Was due to leave ${day(checkOut)}` : `${folio.when === "today" ? "Leaves today" : folio.when === "tomorrow" ? "Leaves tomorrow" : `Leaves ${day(checkOut)}`}, arrived ${day(checkIn)}`;
}
function headline(folio: Folio) {
  const amount = peso(folio.due);
  if (folio.when === "closed") return `${folio.guest} still owes ${amount} on a ${folio.stay?.status === "no_show" ? "missed" : "cancelled"} booking`;
  return `${folio.guest} ${folio.when === "left" ? "left" : folio.overstay ? "is past checkout" : folio.when === "today" ? "leaves today" : folio.when === "tomorrow" ? "leaves tomorrow" : "is staying"} with ${amount} unpaid`;
}

/** Haven Folios: who leaves next, what they still owe and a guided correction. */
export default function HavenFolios({ search, setSearch }: { search: string; setSearch: (value: string) => void }) {
  const first = useRecords<FolioDesk>(URL, 0);
  const [fresh, setFresh] = useState<FolioDesk>();
  const [stale, setStale] = useState(false);
  // A link to one folio arrives as a search, which belongs to the list.
  const [view, setView] = useState(() => search.trim() ? 1 : 0);
  const [show, setShow] = useState(() => search.trim() ? "all" : "due");
  const [limit, setLimit] = useState(PAGE);
  const [wide, setWide] = useState<FolioWhen[]>([]);
  const [openId, setOpenId] = useState("");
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
  async function save(folio: Folio, request: { url: string; body: object }, idempotencyKey: string) {
    const response = await fetchPublic(request.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...request.body, idempotencyKey }) });
    const body = await readResponse(response);
    if (!response.ok) { void reread(); throw new Error(body.error); }
    await reread();
    return `Correction saved. Balance now: ${standing({ due: Number(body.data?.folioBalance ?? 0), credit: Number(body.data?.folioCredit ?? 0) })}.`;
  }
  function tabKey(event: KeyboardEvent) {
    const next = { ArrowRight: 1 - view, ArrowLeft: 1 - view, Home: 0, End: 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault(); setView(next); document.getElementById(`hf-tab-${next}`)?.focus();
  }
  const choose = (next: string) => { setShow(next); setLimit(PAGE); };

  const head = <header className="si-title"><div><h1>Haven Folios</h1><p className="gv-muted">{!desk ? "What each guest still owes" : desk.assigned ? `You can correct up to ${peso(desk.limit)} at a time. The Owner makes larger corrections.` : "View only. The Owner or the assigned day-close Manager makes corrections."}</p></div>
    {desk && <div className="si-options"><div className="hs-tabs" role="tablist" aria-label="View">{TABS.map((name, index) => <button key={name} role="tab" id={`hf-tab-${index}`} aria-controls="hf-panel" aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)} onKeyDown={tabKey}>{name}</button>)}</div>
      <button className="si-button" disabled={refreshing} onClick={() => void reread()}><RefreshCw size={15} aria-hidden />Refresh</button></div>}</header>;
  if (!desk) return <section className="si-workspace gv hs hr hf" aria-label="Haven Folios">{head}{first.failed
    ? <div className="si-box si-empty" role="alert"><h3>Folios could not be loaded</h3><p>No amounts are shown because they could not be checked. Nothing was changed.</p><button className="si-button gv-retry" onClick={first.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
    : <div role="status" aria-label="Loading folios"><HavenSkeletonCard hasHeader /></div>}</section>;

  const { folios } = desk, due = folios.filter(isDue), held = folios.filter(folio => folio.credit > 0), top = due[0], text = search.trim().toLowerCase();
  const heldText = held.length ? `${peso(addUp(held, "credit"))} is held as guest credit.` : "";
  const pool = folios.filter(VIEWS.find(([key]) => key === show)![2]);
  const rows = text ? pool.filter(folio => [folio.guest, placeOf(folio), folio.reservationId].join(" ").toLowerCase().includes(text)) : pool;
  const selected = folios.find(folio => folio.id === openId);
  const recent = folios.flatMap(folio => folio.fixes.map(fix => ({ folio, fix }))).sort((a, b) => b.fix.at.localeCompare(a.fix.at)).slice(0, 5);

  return <section className="si-workspace gv hs hr hf" aria-label="Haven Folios">{head}
    <div className="hs-panel">
      {top ? <section className="gv-hero hr-hero" aria-label="Look at this first"><span className="hr-room" aria-hidden="true">{top.room ?? "–"}</span>
        <div><p className="hr-headline">{headline(top)}</p><p>{peso(addUp(due, "due"))} is unpaid on {due.length} {due.length === 1 ? "folio" : "folios"} in all. {heldText}</p></div>
        <button className="si-button" onClick={() => setOpenId(top.id)}>Open folio</button></section>
        : <section className="gv-hero hr-hero" aria-label="Look at this first" data-clear><div><p className="hr-headline">Nothing to collect now</p><p>{heldText || "No guest in the hotel owes a balance."}</p></div></section>}
      {stale && <div className="si-box hs-cleared" role="alert"><p><strong>The latest amounts could not be loaded</strong> What you see may be out of date.</p><button className="si-button" disabled={refreshing} onClick={() => void reread()}><RefreshCw size={15} aria-hidden />Try again</button></div>}
      <div className="hs-panel" id="hf-panel" role="tabpanel" aria-labelledby={`hf-tab-${view}`}>
        {view === 0 ? <section className="si-box hr-map hf-map" aria-label="Folios by departure"><header><h2>Who leaves next</h2><p className="gv-muted">Collect the balance before the guest leaves. Pick a folio to open it.</p></header>
          <ul>{GROUPS.map(([when, name]) => {
            // Guests who left with everything paid need nothing more, so they stay in the list only.
            const past = when === "left" || when === "closed", group = folios.filter(folio => folio.when === when && !(past && isSettled(folio))), owed = addUp(group, "due");
            if (when === "closed" && !group.length) return null;
            const shown = wide.includes(when) ? group : group.slice(0, ROW);
            return <li key={when}><div className="hr-floor"><strong>{name}</strong><small>{owed ? `${peso(owed)} due` : group.length ? "Nothing due" : past ? "All settled" : "No guests"}</small></div>
              <div className="hf-tiles">{shown.map(folio => <button key={folio.id} data-key={folioTone(folio)} aria-label={`${placeOf(folio)}, ${folio.guest}, ${standing(folio)}`} onClick={() => setOpenId(folio.id)}><b>{folio.room ?? "–"}</b><span>{folio.guest}</span><strong>{folio.due ? peso(folio.due) : standing(folio)}</strong></button>)}
                {group.length > shown.length && <button className="hf-more" onClick={() => setWide([...wide, when])}>Show {group.length - shown.length} more</button>}</div></li>; })}</ul>
          <ul className="hr-key" aria-label="Colors"><li data-key="bad">Due now</li><li data-key="warn">Due later</li><li data-key="held">Guest credit held</li><li data-key="ok">Settled</li></ul></section>
          : <><div className="hs-tools"><div className="gv-pills" role="group" aria-label="Show only">{VIEWS.map(([key, name, test]) => <button key={key} aria-pressed={show === key} onClick={() => choose(key)}>{name}<b>{folios.filter(test).length}</b></button>)}</div>
            <HavenSearchInput value={search} onValueChange={value => { setSearch(value); setLimit(PAGE); if (value.trim() && !text) setShow("all"); }} label="Find a folio" placeholder="Room or guest" /></div>
          <section className="si-box hs-list hr-list" aria-label="Folios"><header><h2>{text ? "Matching folios" : VIEWS.find(([key]) => key === show)![1]}</h2><p className="gv-muted">Guests who leave first are on top</p></header>
            {rows.length ? <><div className="hr-cols" aria-hidden="true"><span>Room</span><span>Guest</span><span>Paid so far</span><span>Balance</span><span /></div>
              <ul>{rows.slice(0, limit).map(folio => <li key={folio.id} className="hr-row"><span className="hr-place" aria-hidden="true">{folio.room ?? "–"}</span>
                <button className="gv-name hr-what" onClick={() => setOpenId(folio.id)}><strong><span className="sr-only">{placeOf(folio)}: </span>{folio.guest}</strong><small>{stayText(folio)}</small></button>
                <span className="hr-why"><PayBar folio={folio} /><small>{peso(folio.paid)} paid of {peso(folio.total)}</small></span>
                <span className="hr-status hf-money" data-key={folioTone(folio)}><b>{folio.closed ? "Cancelled" : standing(folio)}</b></span>
                <button className="si-button" aria-label={`Open folio, ${placeOf(folio)}, ${folio.guest}`} onClick={() => setOpenId(folio.id)}>Open</button></li>)}</ul>
              {rows.length > limit && <button className="si-button hr-more" onClick={() => setLimit(value => value + PAGE)}>Show more, {rows.length - limit} left</button>}</>
              : <div className="si-empty"><h3>No folios here</h3><p>{text ? "Try another room or guest." : "No folio is in this group now."}</p>{(text || show !== "all") && <button className="si-button gv-retry" onClick={() => { setSearch(""); choose("all"); }}>Show all folios</button>}</div>}</section></>}
      </div>
      {recent.length > 0 && <section className="si-box hs-list" aria-label="Recent corrections"><header><h2>Recent corrections</h2><p className="gv-muted">Each one is a new entry. The original stays on record.</p></header>
        <ul className="hr-plain">{recent.map(({ folio, fix }) => <li key={fix.id}><span>{fixTitle(folio, fix)}, {folio.room ? placeOf(folio) : folio.guest}</span><b>{signedPeso(fix.amount)}</b><small>{[day(fix.at), fix.reason].filter(Boolean).join(", ")}</small></li>)}</ul></section>}
    </div>
    {selected && <FolioDialog key={selected.id} folio={selected} stay={stayText(selected)} limit={desk.limit} canFix={desk.assigned} save={save} onClose={() => setOpenId("")} />}
  </section>;
}
