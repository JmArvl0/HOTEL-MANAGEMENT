"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ChevronRight, ClipboardPen, Hammer, ListChecks, PackageMinus, PenLine, RefreshCw, ScanSearch, Truck, UserRound, type LucideIcon } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { ModalRows } from "@/components/ui/modal-parts";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useRecords } from "@/components/ui/use-records";
import PurchaseOrderList, { orderItems, ReceiveDelivery, type PoOrder, type PoVendor, type ReceiveOrder } from "@/components/manager/inventory-replenishment-panel";
import { QuantityStepper } from "@/components/manager/quantity-stepper";
import { countedTotal, newCount, SupplyCount, type CountDraft } from "@/components/manager/supply-count";
import { SupplyIcon } from "@/components/manager/supply-icon";
import { useStockMovement, type StockChange } from "@/components/manager/use-stock-movement";
import type { InventoryRisk } from "@/lib/analytics/inventory";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import { amount, byUrgency, canReceive, daysLeft, incoming, isLow, levelFill, movementText, normalizeSupply, parseQuantity, plural, signed, type SuppliesData, type Supply } from "@/lib/supplies";
import type { Role } from "@/lib/types";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./haven-supplies.css";

export type SupplyDeliveries = {
  /** Null while loading or after a failed read. Never treat it as "no deliveries". */
  orders: PoOrder[] | null; vendors: PoVendor[]; error: string; receivingOnly: boolean;
  retry: () => void; receive: ReceiveOrder; cancel: (order: PoOrder) => void;
};
type Kind = StockChange["kind"];
const OTHER = "Something else";
const REASONS: Record<Kind, [string, LucideIcon][]> = {
  issue: [["Room restock", PackageMinus], ["Guest request", UserRound], ["Damaged or lost", Hammer], [OTHER, PenLine]],
  count: [["Physical count", ListChecks], ["Damaged or lost", Hammer], ["Recorded wrong", ScanSearch], [OTHER, PenLine]],
};
const views = ["Supplies", "Deliveries"];

// An unfinished count survives a visit to another section, for the same person. A reload clears it, after the browser asks.
let parked: { actor: string; draft: CountDraft } | undefined;

/** Haven Supplies: what is on the shelf, what is running out and what is arriving. */
export default function SuppliesPanel({ role, actorId = "", refreshVersion = 0, deliveries }: { role: Role; actorId?: string; refreshVersion?: number; deliveries?: SupplyDeliveries }) {
  const canRecord = role === "housekeeping" || role === "maintenance";
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<SuppliesData>();
  const [source, setSource] = useState<SuppliesData>();
  const [view, setView] = useState(0);
  const [show, setShow] = useState("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState("");
  const [receivingId, setReceivingId] = useState("");
  const [draft, setDraft] = useState<CountDraft | undefined>(() => canRecord && parked?.actor === actorId ? parked.draft : undefined);
  const [counting, setCounting] = useState(false);
  const feedback = useToasts();
  const save = useStockMovement();
  const records = useRecords<SuppliesData>("/api/inventory/movements", revision + refreshVersion);
  const estimates = useRecords<{ inventory?: { items?: InventoryRisk[] } }>("/api/analytics/insights", 0);
  // Keep the last good balances on screen while a newer read is on its way.
  if (records.data && records.data !== source) { setSource(records.data); setData({ items: records.data.items.map(normalizeSupply), movements: records.data.movements }); }
  const reload = () => setRevision(value => value + 1);

  const unsaved = countedTotal(draft) > 0;
  useEffect(() => { parked = draft && unsaved ? { actor: actorId, draft } : undefined; }, [draft, unsaved, actorId]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const title = <div><h1>Haven Supplies</h1><p className="gv-muted">{data ? "What is on the shelf, what is running out and what is arriving" : records.failed ? "The last check did not finish" : "Loading supplies…"}</p></div>;
  if (!data) return <section className="si-workspace gv hs hp" aria-label="Haven Supplies"><header className="si-title">{title}</header>
    {records.failed ? <div className="si-box si-empty" role="alert"><h3>Supplies could not be loaded</h3><p>No balance is shown because it may be out of date. Nothing was changed.</p>
      <button className="si-button primary gv-retry" onClick={records.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
      : <div role="status" aria-label="Loading supplies"><HavenSkeletonCard hasHeader /></div>}
  </section>;

  const { items, movements } = data;
  const orders = deliveries?.orders ?? null;
  const risks = estimates.data ? new Map((estimates.data.inventory?.items ?? []).map(risk => [risk.itemId, risk])) : null;
  const lasts = (item: Supply) => {
    if (item.quantity === 0) return "None left";
    if (!risks) return estimates.failed ? "Not available" : "Checking…";
    const days = daysLeft(item, risks.get(item.id));
    return days === null ? "Not enough history" : days < 1 ? "Less than a day" : `About ${plural(days, "day")}`;
  };
  const due = (item: Supply): { text: string; tone?: string } => {
    if (!orders) return { text: deliveries?.error ? "Not checked" : "Checking…" };
    const coming = incoming(orders, item.id);
    if (coming) return { text: `${amount(coming)} arriving`, tone: "good" };
    if (orders.some(order => order.status === "pending_approval" && order.items?.some(line => line.itemId === item.id))) return { text: "Order not approved yet" };
    return isLow(item) ? { text: "No delivery coming", tone: "warn" } : { text: "Not needed yet" };
  };

  const low = items.filter(isLow), out = low.filter(item => item.quantity === 0).length, short = low.length - out;
  const bare = orders ? low.filter(item => !incoming(orders, item.id)).length : 0;
  const summary = [[out && `${out} out`, short && `${short} at or below minimum`].filter(Boolean).join(", "),
    orders && (bare === low.length && low.length > 1 ? "None have a delivery coming" : bare ? `${bare} ${bare === 1 ? "has" : "have"} no delivery coming` : low.length === 1 ? "A delivery is coming" : "All have a delivery coming")].filter(Boolean).join(". ");
  const open = orders?.filter(canReceive) ?? [];
  const receiving = open.find(order => order.id === receivingId);
  const categories = [...new Set(items.map(item => item.category))].sort();
  const text = search.trim().toLowerCase();
  const filter = show === "low" || categories.includes(show.slice(1)) ? show : "";
  const visible = items.filter(item => (!filter || (filter === "low" ? isLow(item) : item.category === filter.slice(1))) && (!text || `${item.name} ${item.category}`.toLowerCase().includes(text))).sort(byUrgency);
  const selected = items.find(item => item.id === openId);

  function startCount() { setDraft(value => value ?? newCount()); setCounting(true); window.scrollTo?.({ top: 0 }); }
  function finishCount(saved: number) {
    setDraft(undefined); setCounting(false);
    feedback.push({ title: saved ? `${plural(saved, "correction")} saved` : "Count finished. No balance changed.", tone: "success" });
  }
  function tabKey(event: KeyboardEvent) {
    const next = { ArrowRight: 1 - view, ArrowLeft: 1 - view, Home: 0, End: 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault(); setView(next); document.getElementById(`hp-tab-${next}`)?.focus();
  }

  const row = (item: Supply) => { const coming = deliveries && due(item); return <li key={item.id} className="hp-row" data-low={isLow(item) || undefined}><button onClick={() => setOpenId(item.id)}>
    <span className="gv-chip"><SupplyIcon item={item} /></span>
    <span className="gv-name"><strong>{item.name}</strong><small>{item.category}</small></span>
    <span className="hp-level"><span className="hp-bar" data-mark={item.reorder_point > 0 || undefined} aria-hidden="true"><i style={{ width: `${levelFill(item)}%` }} /></span>
      <span><b>{amount(item.quantity)}</b> <span>minimum {amount(item.reorder_point)}</span></span></span>
    <span className="hp-lasts"><span className="sr-only">Expected to last: </span>{lasts(item)}</span>
    {coming && <span className="hp-due" data-tone={coming.tone}>{coming.text}</span>}
    <ChevronRight className="hp-open" size={17} aria-hidden /></button></li>; };
  const needs = visible.filter(isLow), enough = visible.filter(item => !isLow(item));

  const supplies = <>
    <section className="gv-hero hp-hero" aria-label="Stock now"><div><p className="hp-headline">{!items.length ? "No supplies yet" : low.length ? `${plural(low.length, "supply", "supplies")} ${low.length === 1 ? "needs" : "need"} stock` : "Every supply is above minimum"}</p>
      <p>{!items.length ? "Supply Chain adds the supplies the hotel tracks" : low.length ? `${summary}.` : `${plural(items.length, "supply", "supplies")} tracked`}</p></div>
      {canRecord && items.length > 0 && <button className="si-button" onClick={startCount}><ListChecks size={18} aria-hidden />{unsaved ? `Continue count, ${countedTotal(draft)} of ${items.length}` : "Start a count"}</button>}</section>
    {deliveries?.error ? <div className="si-box hs-cleared" role="alert"><p><strong>Deliveries could not be checked</strong> Stock balances below are still correct.</p><button className="si-button" onClick={deliveries.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
      : open.length > 0 && <section className="hs-alerts" aria-label="Deliveries to receive"><button className="si-box" onClick={() => open.length === 1 ? setReceivingId(open[0].id) : setView(1)}>
        <span className="gv-chip" data-tone="blue"><Truck size={20} aria-hidden /></span><span className="gv-name"><strong>{plural(open.length, "delivery", "deliveries")} to receive</strong>
          <small>{open.length === 1 ? orderItems(open[0]) : "Open the list to check them in"}</small></span><span className="hs-go"><span>{open.length === 1 ? "Check it in" : "See deliveries"}</span><ChevronRight size={16} aria-hidden /></span></button></section>}
    {items.length > 0 && <><div className="hs-tools"><div className="gv-pills" role="group" aria-label="Show only">
      {[["", "All", items.length] as const, ["low", "Needs stock", low.length] as const, ...categories.map(name => [`=${name}`, name, items.filter(item => item.category === name).length] as const)].map(([key, label, count]) =>
        <button key={key} aria-pressed={filter === key} onClick={() => setShow(key)}>{label}<b>{count}</b></button>)}</div>
      <HavenSearchInput value={search} onValueChange={setSearch} label="Find a supply" placeholder="Find a supply" /></div>
    <section className="si-box hs-list hp-list" data-due={!!deliveries || undefined} aria-label="Supplies">
      {visible.length > 0 && <div className="hp-cols" aria-hidden="true"><span>Supply</span><span>On the shelf</span><span>Expected to last</span>{deliveries && <span>Delivery</span>}</div>}
      {needs.length > 0 && <><h3>Needs stock</h3><ul>{needs.map(row)}</ul></>}
      {enough.length > 0 && <><h3>Enough stock</h3><ul>{enough.map(row)}</ul></>}
      {!visible.length && <div className="si-empty"><h3>Nothing matches</h3><p>Try another name or filter.</p><button className="si-button gv-retry" onClick={() => { setSearch(""); setShow(""); }}>Clear filters</button></div>}
    </section></>}
  </>;

  return <section className="si-workspace gv hs hp" aria-label="Haven Supplies">
    <header className="si-title">{title}{!counting && <div className="si-options">
      {deliveries && <div className="hs-tabs" role="tablist" aria-label="View">{views.map((name, index) => <button key={name} role="tab" id={`hp-tab-${index}`} aria-controls="hp-panel" aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)} onKeyDown={tabKey}>{name}</button>)}</div>}
      <button className="si-button" disabled={!records.data && !records.failed} onClick={() => { reload(); deliveries?.retry(); }}><RefreshCw size={15} aria-hidden />Refresh</button></div>}</header>
    {records.failed && <div className="si-box hs-cleared" role="alert"><p><strong>The latest balances could not be loaded</strong> You are seeing the last ones that were.</p><button className="si-button" onClick={records.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>}
    {counting && draft ? <div className="hs-panel"><SupplyCount items={items} draft={draft} onChange={next => setDraft(value => value && next(value))} onLeave={() => setCounting(false)} onDone={finishCount} save={save} reload={reload} /></div>
      : <div className="hs-panel" {...(deliveries ? { id: "hp-panel", role: "tabpanel", "aria-labelledby": `hp-tab-${view}` } : {})}>
        {view === 0 ? supplies : deliveries?.error ? <div className="si-box si-empty" role="alert"><h3>Deliveries could not be loaded</h3><p>Nothing was changed.</p><button className="si-button primary gv-retry" onClick={deliveries.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
          : deliveries && orders ? <PurchaseOrderList orders={orders} vendors={deliveries.vendors} receivingOnly={deliveries.receivingOnly} onReceive={deliveries.receive} onCancel={deliveries.cancel} />
            : <div role="status" aria-label="Loading deliveries"><HavenSkeletonCard hasHeader /></div>}</div>}
    <ToastStack controller={feedback} />
    {receiving && deliveries && <ReceiveDelivery key={`${receiving.id}-${receiving.version}`} order={receiving} onReceive={deliveries.receive} onClose={() => setReceivingId("")} />}
    {selected && <SupplyDialog key={selected.id} item={selected} canRecord={canRecord} lasts={lasts(selected)} due={deliveries && due(selected).text} movements={movements.filter(move => move.item_id === selected.id).slice(0, 8)}
      save={save} reload={reload} onClose={() => setOpenId("")} onSaved={left => { setOpenId(""); reload(); feedback.push({ title: `${selected.name}: ${amount(left)} ${selected.unit} on the shelf`, tone: "success" }); }} />}
  </section>;
}

function SupplyDialog({ item, canRecord, lasts, due, movements, save, reload, onClose, onSaved }: {
  item: Supply; canRecord: boolean; lasts: string; due?: string; movements: SuppliesData["movements"];
  save: (change: StockChange) => Promise<number>; reload: () => void; onClose: () => void; onSaved: (left: number) => void;
}) {
  const [kind, setKind] = useState<Kind>("issue");
  const [quantity, setQuantity] = useState("");
  // The balance version the person counted against. Only clearing the number starts a new one.
  const [version, setVersion] = useState<string | null>(null);
  const [reason, setReason] = useState(REASONS.issue[0][0]);
  const [other, setOther] = useState("");
  const [place, setPlace] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amountField = useRef<HTMLInputElement>(null), placeField = useRef<HTMLInputElement>(null), otherField = useRef<HTMLInputElement>(null);
  const using = kind === "issue";
  const value = parseQuantity(quantity);
  const after = value === null ? null : using ? Number((item.quantity - value).toFixed(2)) : value;
  const moved = !using && version !== null && version !== item.updated_at;
  const words = (reason === OTHER ? other : reason).trim();
  const badAmount = value === null ? "Use a number with up to 2 decimals." : using && value === 0 ? "Enter how many you are taking." : after! < 0 ? `Only ${amount(item.quantity)} ${item.unit} on the shelf.` : "";

  function type(next: string) { setQuantity(next); setError(""); setVersion(current => next === "" ? null : current ?? item.updated_at); }
  function choose(next: Kind) { setKind(next); setReason(REASONS[next][0][0]); type(""); setTried(false); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || moved) return;
    setTried(true);
    if (value === null || badAmount) { amountField.current?.focus(); return; }
    if (words.length < 3) { otherField.current?.focus(); return; }
    if (!place.trim()) { placeField.current?.focus(); return; }
    setBusy(true); setError("");
    try { onSaved(await save({ itemId: item.id, kind, quantity: value, expectedUpdated: using ? null : version, reason: words, reference: place.trim() })); }
    catch (problem) { setError(userMessage(problem, "Save unavailable. Keep your entries and retry.")); setBusy(false); reload(); }
  }

  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={item.name} description={[item.category, due].filter(Boolean).join(". ")} className="staff-task-dialog ax-dialog hs-dialog"
    aside={<div className="modal-stack" aria-live="polite">
      <h3>{canRecord && after !== null && after !== item.quantity ? "After this" : "On the shelf"}</h3>
      <p className="modal-aside-value" data-tone={after !== null && after < 0 ? "warn" : undefined}>{after !== null && after < 0 ? "Not enough" : amount(canRecord && after !== null ? after : item.quantity)}</p>
      <p data-tone={after !== null && after >= 0 ? after <= item.reorder_point ? "warn" : "ok" : undefined}>{item.unit}{after !== null && after >= 0 && (after <= item.reorder_point ? ", at or below minimum" : ", above minimum")}</p>
      <ModalRows rows={[["On the shelf now", `${amount(item.quantity)} ${item.unit}`], ["Minimum", amount(item.reorder_point)], ["Expected to last", lasts]]} />
    </div>}
    footer={canRecord ? <div className="staff-task-actions hp-foot"><p>Saved with your name</p><button type="submit" form="hp-form" className="btn btn-accent" disabled={busy || moved}>{busy ? "Saving…" : using ? "Record use" : "Save count"}</button></div> : undefined}>
    <form id="hp-form" className="hs-form hp-form" onSubmit={event => void submit(event)} noValidate>
      {canRecord ? <>
        <div className="hp-kind" role="group" aria-label="What to record">{(["issue", "count"] as const).map(key => <button key={key} type="button" disabled={busy} aria-pressed={kind === key} onClick={() => choose(key)}>{key === "issue" ? <PackageMinus size={17} aria-hidden /> : <ClipboardPen size={17} aria-hidden />}{key === "issue" ? "Use supplies" : "Correct count"}</button>)}</div>
        <div className="hs-field"><span>{using ? "How many are you taking?" : "How many are on the shelf?"}</span>
          <QuantityStepper label={using ? "Taking" : "Counted"} value={quantity} from={using ? 0 : item.quantity} max={using ? item.quantity : undefined} onChange={type} disabled={busy} inputRef={amountField}
            invalid={(tried && !!badAmount) || (after !== null && after < 0)} describedBy="hp-amount" />
          <span id="hp-amount" role={badAmount && (tried || (after !== null && after < 0)) ? "alert" : undefined}>{(tried || (after !== null && after < 0)) && badAmount}</span></div>
        {moved && <div className="hp-moved" role="alert"><strong>The balance changed after you counted</strong><p>It is now {amount(item.quantity)} {item.unit}. Count it again so the correction is right.</p><button type="button" className="btn btn-soft" onClick={() => { type(""); amountField.current?.focus(); }}>Count again</button></div>}
        <fieldset className="hs-field hp-reasons" disabled={busy}><legend>Reason</legend><div>{REASONS[kind].map(([label, Icon]) => <label key={label}><input type="radio" name="hp-reason" checked={reason === label} onChange={() => setReason(label)} /><Icon size={17} aria-hidden />{label}</label>)}</div></fieldset>
        {reason === OTHER && <label className="hs-field">What happened<input ref={otherField} aria-label="What happened" aria-describedby="hp-other" value={other} maxLength={500} disabled={busy} aria-invalid={(tried && words.length < 3) || undefined} onChange={event => setOther(event.target.value)} />{tried && words.length < 3 && <span id="hp-other" role="alert">Enter a short reason.</span>}</label>}
        <label className="hs-field">Room or place<input ref={placeField} aria-label="Room or place" aria-describedby="hp-place" value={place} maxLength={120} disabled={busy} placeholder={using ? "Room 508" : "4th floor storeroom"} aria-invalid={(tried && !place.trim()) || undefined} onChange={event => setPlace(event.target.value)} />{tried && !place.trim() && <span id="hp-place" role="alert">Enter the room or place.</span>}</label>
        {error && <p className="hs-note hp-error" role="alert">{error}</p>}
      </> : <p className="hs-note">Housekeeping and Maintenance record use and counts.</p>}
      <div className="hp-history"><h3>Recent changes</h3>{movements.length ? <ul>{movements.map(move => { const { change, what, where } = movementText(move); return <li key={move.id}><span>{what}{where && `, ${where}`}</span><b data-in={change > 0 || undefined}>{signed(change)}</b><small>{formatHotelDateTime(move.created_at)}</small></li>; })}</ul>
        : <p>Nothing in the hotel’s latest 100 stock changes.</p>}</div>
    </form></Modal>;
}
