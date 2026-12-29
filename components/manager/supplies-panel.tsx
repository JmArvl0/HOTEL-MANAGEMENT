"use client";

import { SlidingRail } from "@/components/ui/sliding-rail";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { Check, CircleAlert, ChevronRight, ClipboardPen, Hammer, ListChecks, PackageMinus, PenLine, RefreshCw, ScanSearch, Truck, UserRound, type LucideIcon } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useRecords } from "@/components/ui/use-records";
import PurchaseOrderList, { ReceiveDelivery, type PoOrder, type PoVendor, type ReceiveOrder } from "@/components/manager/inventory-replenishment-panel";
import { QuantityStepper } from "@/components/manager/quantity-stepper";
import { countedTotal, newCount, SupplyCount, type CountDraft } from "@/components/manager/supply-count";
import { SupplyViewSwitch, type SupplyView } from "./supply-view-switch";
import { ServiceArt } from "@/components/shared/service-art";
import { useStockMovement, type StockChange } from "@/components/manager/use-stock-movement";
import type { InventoryRisk } from "@/lib/analytics/inventory";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import { amount, byUrgency, canReceive, daysLeft, incoming, isLow, levelFill, movementText, normalizeSupply, outstanding, parseQuantity, plural, signed, type SuppliesData, type Supply } from "@/lib/supplies";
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
const levels = ["All", "Out", "Low", "In stock"] as const;
type Level = typeof levels[number];
const level = (item: Supply): Level => !item.quantity ? "Out" : isLow(item) ? "Low" : "In stock";

function StockLevel({ item }: { item: Supply }) {
  const Icon = isLow(item) ? CircleAlert : Check;
  return <span className="hp-status"><Icon size={14} aria-hidden />{!item.quantity ? "Out of stock" : isLow(item) ? "Low stock" : "In stock"}</span>;
}

function Activity({ items, movements, onSelect }: SuppliesData & { onSelect: (id: string) => void }) {
  const [filter, setFilter] = useState("");
  const catalog = new Map(items.map(item => [item.id, item]));
  const visible = movements.filter(move => !filter || move.item_id === filter);
  return <section className="si-box hp-activity" aria-label="Stock activity">
    <header className="si-heading"><h2>Recent movements</h2>
      <select aria-label="Filter movements by supply" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">All supplies</option>
        {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></header>
    {visible.length ? <ul>{visible.map(move => {
      const item = catalog.get(move.item_id);
      const { change, what, where } = movementText(move);
      return <li key={move.id}><button type="button" disabled={!item} onClick={() => onSelect(move.item_id)}>
        <span className="hp-art"><ServiceArt fallback="package" kind={item?.name ?? "supply"} /></span>
        <span className="gv-name"><strong>{item?.name ?? "Archived supply"}</strong>
          <small>{[what, where].filter(Boolean).join(" · ")}</small></span>
        <time dateTime={move.created_at}>{formatHotelDateTime(move.created_at)}</time>
        <b data-in={change > 0 || undefined}>{signed(change)} {item?.unit}</b>
        {item && <ChevronRight size={16} aria-hidden />}
      </button></li>;
    })}</ul> : <p className="si-empty">No changes in the latest 100 movements.</p>}
  </section>;
}

// An unfinished count survives a visit to another section, for the same person. A reload clears it, after the browser asks.
let parked: { actor: string; draft: CountDraft } | undefined;

/** Haven Supplies: what is on the shelf, what is running out and what is arriving. */
export default function SuppliesPanel({ role, actorId = "", initialItemId = "", refreshVersion = 0, deliveries }: { role: Role; actorId?: string; initialItemId?: string; refreshVersion?: number; deliveries?: SupplyDeliveries }) {
  const canRecord = role === "housekeeping" || role === "maintenance";
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<SuppliesData>();
  const [source, setSource] = useState<SuppliesData>();
  const views = deliveries ? ["Stock", "Deliveries", "Activity"] : ["Stock", "Activity"];
  const [view, setView] = useState("Stock");
  const [layout, setLayout] = useState<SupplyView>("Shelves");
  const [show, setShow] = useState<Level>("All");
  const [category, setCategory] = useState("");
  const [lastSelected, setLastSelected] = useState(initialItemId);
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState(initialItemId);
  const [receivingId, setReceivingId] = useState("");
  const [draft, setDraft] = useState<CountDraft | undefined>(() => canRecord && parked?.actor === actorId ? parked.draft : undefined);
  const [counting, setCounting] = useState(false);
  const feedback = useToasts();
  const save = useStockMovement();
  const records = useRecords<SuppliesData>("/api/inventory/movements", revision + refreshVersion);
  const estimates = useRecords<{ inventory?: { items?: InventoryRisk[] } }>("/api/analytics/insights", revision + refreshVersion);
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

  const title = <h1>Hotel supplies</h1>;
  if (!data) return <section className="si-workspace gv hs hsup" aria-label="Hotel supplies"><header className="si-title">{title}</header>
    {records.failed ? <div className="si-box si-empty" role="alert"><h3>Supplies could not be loaded</h3>
      <button className="si-button primary gv-retry" onClick={records.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
      : <div role="status" aria-label="Loading supplies"><HavenSkeletonCard hasHeader /></div>}
  </section>;

  const { items, movements } = data;
  const orders = deliveries?.error ? null : deliveries?.orders ?? null;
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

  const open = orders?.filter(canReceive) ?? [];
  const receiving = open.find(order => order.id === receivingId);
  const categories = [...new Set(items.map(item => item.category))].sort();
  const text = search.trim().toLowerCase();
  const group = categories.includes(category) ? category : "";
  const matching = items.filter(item => (!group || item.category === group) && (!text || `${item.name} ${item.category}`.toLowerCase().includes(text)));
  const visible = matching.filter(item => show === "All" || level(item) === show).sort(byUrgency);
  // Order groups by their most urgent item, then by urgency within each group.
  const shelves = new Map<string, Supply[]>();
  for (const item of visible) {
    if (!shelves.has(item.category)) shelves.set(item.category, []);
    shelves.get(item.category)!.push(item);
  }
  const selected = items.find(item => item.id === openId);
  function selectItem(id: string) { setOpenId(id); setLastSelected(id); }

  function startCount() { setDraft(value => value ?? newCount()); setCounting(true); window.scrollTo?.({ top: 0 }); }
  function finishCount(saved: number) {
    setDraft(undefined); setCounting(false);
    feedback.push({ title: saved ? `${plural(saved, "correction")} saved` : "Count finished. No balance changed.", tone: "success" });
  }
  function tabKey(event: KeyboardEvent) {
    const index = views.indexOf(view);
    const next = { ArrowRight: (index + 1) % views.length, ArrowLeft: (index + views.length - 1) % views.length, Home: 0, End: views.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setView(views[next]);
    document.getElementById(`hp-tab-${views[next]}`)?.focus();
  }

  function row(item: Supply) {
    const coming = deliveries && due(item);
    const days = item.quantity ? daysLeft(item, risks?.get(item.id)) : 0;
    return <li key={item.id} className="hp-entry" data-level={level(item)}>
      <button type="button" aria-haspopup="dialog" aria-current={lastSelected === item.id || undefined} onClick={() => selectItem(item.id)}>
        <span className="hp-art"><ServiceArt fallback="package" kind={item.name} /></span>
        <span className="hp-name"><strong>{item.name}</strong>{layout === "Logbook" && <small>{item.category}</small>}</span>
        <span className="hp-hand"><b>{amount(item.quantity)}</b> {item.unit}</span>
        <span className="hp-min"><span className={layout === "Logbook" ? "sr-only" : undefined}>Min </span>{amount(item.reorder_point)}</span>
        {layout === "Shelves" ? <span className="hp-bar" data-mark={item.reorder_point > 0 || undefined} aria-hidden="true"><i style={{ width: `${levelFill(item)}%` }} /></span>
          : <>
            <span className="hp-lasts">
              {days !== null && <span className="hp-days" aria-hidden>{Array.from({ length: 7 }, (_, i) => <i key={i} data-filled={i < days || undefined} />)}</span>}
              <span className="sr-only">Expected to last </span>{lasts(item)}
            </span>
            {coming && <span className="hp-due" data-tone={coming.tone}>{coming.text}</span>}
          </>}
        <StockLevel item={item} />
        <ChevronRight className="hp-open" size={17} aria-hidden />
      </button></li>;
  }

  const supplies = <>
    {deliveries?.error && <div className="si-box hs-cleared" role="alert"><strong>Deliveries could not be checked</strong><button className="si-button" onClick={deliveries.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>}
    {!items.length ? <div className="si-box si-empty"><h3>No supplies yet</h3><p>Supply Chain adds items for the hotel.</p></div> : <>
      <div className="hp-tools">
        <div className="hp-levels" role="group" aria-label="Stock level">
          {levels.map(key => <button key={key} aria-pressed={show === key} onClick={() => setShow(key)}>
            {key}{(key === "Out" || key === "Low") && <b>{matching.filter(item => level(item) === key).length}</b>}
          </button>)}
        </div>
        <HavenSearchInput value={search} onValueChange={setSearch} debounceMs={100} label="Find a supply" placeholder="Find a supply" />
        <select value={group} aria-label="Supply group" onChange={event => setCategory(event.target.value)}>
          <option value="">All groups</option>
          {categories.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <SupplyViewSwitch value={layout} onChange={setLayout} />
      </div>
      <section aria-label="Supplies">
        {!visible.length ? <div className="si-box si-empty"><h3>Nothing matches</h3>
          <button className="si-button gv-retry" onClick={() => { setSearch(""); setShow("All"); setCategory(""); }}>Clear filters</button>
        </div> : layout === "Shelves" ? <div className="hp-shelves">
          {[...shelves].map(([name, members]) => <section key={name} style={{ "--hp-n": members.length } as CSSProperties}>
            <h2>{name}</h2>
            <ul>{members.map(row)}</ul>
          </section>)}
        </div> : <div className="si-box hp-logbook" data-due={!!deliveries || undefined}>
          <div className="hp-cols" aria-hidden="true"><span>Supply</span><span>On hand</span><span>Minimum</span><span>Estimated days left</span>{deliveries && <span>Incoming</span>}<span>Level</span></div>
          <ul>{visible.map(row)}</ul>
        </div>}
      </section>
    </>}
  </>;

  return <section className="si-workspace gv hs hsup" aria-label="Hotel supplies">
    <header className="si-title">{title}
      {!counting && <div className="si-options">
        <button className="si-button hp-refresh" aria-label="Refresh" title="Refresh" disabled={!records.data && !records.failed} onClick={() => { reload(); deliveries?.retry(); }}><RefreshCw size={17} aria-hidden /></button>
        {canRecord && items.length > 0 && <button className="si-button primary" onClick={startCount}><ListChecks size={18} aria-hidden />{unsaved ? `Continue count, ${countedTotal(draft)} of ${items.length}` : "Start a count"}</button>}
      </div>}
    </header>
    {records.failed && <div className="si-box hs-cleared" role="alert"><p><strong>Showing the last saved balances.</strong> Refresh failed.</p><button className="si-button" onClick={records.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>}
    {counting && draft ? <div className="hs-panel"><SupplyCount items={items} draft={draft} onChange={next => setDraft(value => value && next(value))} onLeave={() => setCounting(false)} onDone={finishCount} save={save} reload={reload} /></div>
      : <>
        <SlidingRail active={view} role="tablist" aria-label="Supply views">{views.map(name =>
          <button key={name} role="tab" id={`hp-tab-${name}`} aria-controls="hp-panel" aria-selected={view === name} tabIndex={view === name ? 0 : -1} onClick={() => setView(name)} onKeyDown={tabKey}>
            {name}{name === "Deliveries" && open.length > 0 && <b>{open.length}<span className="sr-only"> to receive</span></b>}
          </button>)}
        </SlidingRail>
        <div className="hs-panel" id="hp-panel" role="tabpanel" aria-labelledby={`hp-tab-${view}`}>
          {view === "Stock" ? supplies
            : view === "Activity" ? <Activity items={items} movements={movements} onSelect={selectItem} />
            : deliveries?.error ? <div className="si-box si-empty" role="alert"><h3>Deliveries could not be loaded</h3><button className="si-button primary gv-retry" onClick={deliveries.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
            : deliveries && orders ? <PurchaseOrderList orders={orders} vendors={deliveries.vendors} receivingOnly={deliveries.receivingOnly} onReceive={deliveries.receive} onCancel={deliveries.cancel} />
            : <div role="status" aria-label="Loading deliveries"><HavenSkeletonCard hasHeader /></div>}
        </div>
      </>}
    <ToastStack controller={feedback} />
    {receiving && deliveries && <ReceiveDelivery key={`${receiving.id}-${receiving.version}`} order={receiving} onReceive={deliveries.receive} onClose={() => setReceivingId("")} />}
    {selected && <SupplyDialog key={selected.id} item={selected} canRecord={canRecord} lasts={lasts(selected)} due={deliveries && due(selected).text} movements={movements.filter(move => move.item_id === selected.id).slice(0, 8)}
      deliveryActions={open.filter(order => outstanding(order).some(line => line.itemId === selected.id)).map(order =>
        <button type="button" key={order.id} className="btn btn-soft" onClick={() => { setOpenId(""); setReceivingId(order.id); }}><Truck size={17} aria-hidden />Check delivery · {order.id.slice(0, 8)}</button>)}
      save={save} reload={reload} onClose={() => setOpenId("")} onSaved={left => { setOpenId(""); reload(); feedback.push({ title: `${selected.name}: ${amount(left)} ${selected.unit} on the shelf`, tone: "success" }); }} />}
  </section>;
}

function SupplyDialog({ item, canRecord, lasts, due, movements, deliveryActions, save, reload, onClose, onSaved }: {
  item: Supply; canRecord: boolean; lasts: string; due?: string; movements: SuppliesData["movements"]; deliveryActions: React.ReactNode;
  save: (change: StockChange) => Promise<number>; reload: () => void; onClose: () => void; onSaved: (left: number) => void;
}) {
  const [kind, setKind] = useState<Kind>(item.quantity > 0 ? "issue" : "count");
  const [quantity, setQuantity] = useState("");
  // The balance version the person counted against. Only clearing the number starts a new one.
  const [version, setVersion] = useState<string | null>(null);
  const [reason, setReason] = useState(REASONS[kind][0][0]);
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
    size="md"
    footer={canRecord ? <div className="staff-task-actions hp-foot"><p aria-live="polite">{after !== null && after >= 0 ? `${amount(after)} ${item.unit} after saving${after <= item.reorder_point ? " · At or below minimum" : ""}` : "Saved with your name"}</p><button type="submit" form="hp-form" className="btn btn-accent" disabled={busy || moved}>{busy ? "Saving…" : using ? "Record use" : "Save count"}</button></div> : undefined}>
    <div className="hp-overview">
      <span className="hp-art"><ServiceArt fallback="package" kind={item.name} /></span>
      <div><strong>{amount(item.quantity)} {item.unit}</strong><span>Minimum {amount(item.reorder_point)} · {lasts}</span></div>
      {deliveryActions}
    </div>
    <form id="hp-form" className="hs-form hp-form" onSubmit={event => void submit(event)} noValidate>
      {canRecord ? <>
        <div className="hp-kind" role="group" aria-label="What to record">{(["issue", "count"] as const).map(key => <button key={key} type="button" disabled={busy || (key === "issue" && item.quantity === 0)} aria-pressed={kind === key} onClick={() => choose(key)}>{key === "issue" ? <PackageMinus size={17} aria-hidden /> : <ClipboardPen size={17} aria-hidden />}{key === "issue" ? "Use supplies" : "Correct count"}</button>)}</div>
        <div className="hs-field"><span>{using ? "How many are you taking?" : "How many are on the shelf?"}</span>
          <QuantityStepper label={using ? "Taking" : "Counted"} value={quantity} from={using ? 0 : item.quantity} max={using ? item.quantity : undefined} onChange={type} disabled={busy} inputRef={amountField}
            invalid={(tried && !!badAmount) || (after !== null && after < 0)} describedBy="hp-amount" />
          <span id="hp-amount" role={badAmount && (tried || (after !== null && after < 0)) ? "alert" : undefined}>{(tried || (after !== null && after < 0)) && badAmount}</span></div>
        {moved && <div className="hp-moved" role="alert"><strong>The balance changed after you counted</strong><p>It is now {amount(item.quantity)} {item.unit}. Count it again so the correction is right.</p><button type="button" className="btn btn-soft" onClick={() => { type(""); amountField.current?.focus(); }}>Count again</button></div>}
        <fieldset className="hs-field hp-reasons" disabled={busy}><legend>Reason</legend><div>{REASONS[kind].map(([label, Icon]) => <label key={label}><input type="radio" name="hp-reason" checked={reason === label} onChange={() => setReason(label)} /><Icon size={17} aria-hidden />{label}</label>)}</div></fieldset>
        {reason === OTHER && <label className="hs-field">What happened<input ref={otherField} aria-label="What happened" aria-describedby="hp-other" value={other} maxLength={500} disabled={busy} aria-invalid={(tried && words.length < 3) || undefined} onChange={event => setOther(event.target.value)} />{tried && words.length < 3 && <span id="hp-other" role="alert">Enter a short reason.</span>}</label>}
        <label className="hs-field">Room or place<input ref={placeField} aria-label="Room or place" aria-describedby="hp-place" value={place} maxLength={120} disabled={busy} placeholder={using ? "Room 508" : "4th floor storeroom"} aria-invalid={(tried && !place.trim()) || undefined} onChange={event => setPlace(event.target.value)} />{tried && !place.trim() && <span id="hp-place" role="alert">Enter the room or place.</span>}</label>
        {error && <p className="hs-note hp-error" role="alert">{error}</p>}
      </> : null}
      <details className="hp-history" open={!canRecord}><summary>Recent changes</summary>{movements.length ? <ul>{movements.map(move => { const { change, what, where } = movementText(move); return <li key={move.id}><span>{what}{where && `, ${where}`}</span><b data-in={change > 0 || undefined}>{signed(change)}</b><small>{formatHotelDateTime(move.created_at)}</small></li>; })}</ul>
        : <p>Nothing in the hotel’s latest 100 stock changes.</p>}</details>
    </form></Modal>;
}
