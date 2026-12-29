"use client";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { ArrowRight, ChevronRight, RefreshCw } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalRows } from "@/components/ui/modal-parts";
import "./operation-closing.css";
import { userMessage } from "@/lib/errors";
import {useRef,useState} from "react";
import type {HotelFee} from "@/lib/hotel-operations";
import {cashMoney} from "@/lib/cash-shift-display";
import {HavenSearchInput} from "@/components/ui/haven-data-controls";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
type Quote = { amount:number; version:number; code:string; quantity:number };

export default function HotelFeePicker({ reservationId, onPosted }: { reservationId:string; onPosted?:()=>void }) {
  const { data, error: loadError, loading, refresh } = useHotelResource<HotelFee[]>("/api/staff/hotel-fees");
  const [code, choose] = useState(""), [quantity, count] = useState("1");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const retry = useRef<{ signature:string; key:string } | null>(null);
  const available = data?.filter(item => item.active) ?? [];
  const fee = available.find(item => item.code === code);
  const units = Number(quantity);
  const valid = !!fee && Number.isInteger(units) && units >= 1 && units <= 100;
  function reset() {
    setQuote(null);
    setNotice("");
    setError("");
  }
  async function review() {
    if (!valid || !fee || busy) return;
    setBusy(true);
    reset();
    try {
      const result = await hotelRequest<Quote>("/api/front-desk/fees/quote", {
        feeCode: fee.code, quantity: units, catalogVersion: fee.version, idempotencyKey: crypto.randomUUID(),
      });
      setQuote(result);
    } catch (e) {
      setError(userMessage(e, "Unable to confirm this fee. Refresh the catalog and try again."));
    } finally { setBusy(false); }
  }
  async function post() {
    if (!quote || busy) return;
    setBusy(true);
    setError("");
    const payload = { feeCode:quote.code, quantity:quote.quantity, catalogVersion:quote.version };
    const signature = JSON.stringify([reservationId, payload]);
    if (retry.current?.signature !== signature) retry.current = { signature, key:crypto.randomUUID() };
    try {
      await hotelRequest("/api/front-desk/reservations/" + encodeURIComponent(reservationId) + "/charge",
        { ...payload, idempotencyKey: retry.current.key });
      setNotice("Fee posted to the folio.");
      setQuote(null);
      retry.current = null;
      choose("");
      count("1");
      onPosted?.();
    } catch (e) {
      setError(userMessage(e, "We couldn't confirm the charge. Check the folio before trying again."));
    } finally { setBusy(false); }
  }
  return <section className="oc-section oc-charge" aria-label="Hotel fee">
    {(error || loadError) && <p role="alert">{error || loadError}</p>}
    {notice && <p role="status" className="oc-note" data-tone="green">{notice}</p>}
    {loading ? <p role="status">Loading fee catalog…</p> : !loadError && (available.length ? <>
      <div className="oc-fields">
        <label>Catalog fee
          <select disabled={busy} value={code} onChange={e => { choose(e.target.value); reset(); }}>
            <option value="">Choose a fee</option>
            {available.map(item => <option value={item.code} key={item.code}>{item.name} · {cashMoney(item.unit_amount)}</option>)}
          </select>
        </label>
        <label>Quantity
          <input disabled={busy} type="number" required value={quantity} min={1} max={100} step={1}
            onChange={e => { count(e.target.value); reset(); }}/>
        </label>
      </div>
      {!!fee && !valid && <p role="alert">Enter a whole number from 1 to 100.</p>}
      {quote && <div className="oc-card">
        <div className="oc-row"><strong>{fee?.name} × {quote.quantity}</strong><strong>{cashMoney(quote.amount)}</strong></div>
        <small>Tax follows the reservation’s saved policy.</small>
      </div>}
    </> : <p>No active fees. The Owner can update the catalog. Other authorized charges remain available.</p>)}
    <div className="oc-row">
      <button type="button" className="oc-button" disabled={loading || busy} onClick={() => { reset(); void refresh(); }}>
        <RefreshCw size={16} aria-hidden/>Refresh fees
      </button>
      {!loading && !loadError && !!available.length && (quote ?
        <button type="button" className="oc-button oc-primary" disabled={busy} onClick={() => void post()}>{busy ? "Posting…" : "Post quoted fee"}</button> :
        <button type="button" className="oc-button oc-primary" disabled={busy || !valid} onClick={() => void review()}>{busy ? "Checking…" : "Review fee"}</button>)}
    </div>
  </section>;
}

export function HotelFeeCatalog({ onEdit }: { onEdit?: () => void }) {
  const { data, error, loading, refresh } = useHotelResource<HotelFee[]>("/api/staff/hotel-fees");
  const [search, setSearch] = useState(""), [status, setStatus] = useState("all");
  const [selected, select] = useState<HotelFee | null>(null);
  const term = search.trim().toLowerCase();
  const rows = data?.filter(item => (status === "all" || item.active === (status === "active")) &&
    (item.name + " " + item.code).toLowerCase().includes(term));
  return <section className="oc-section">
    <header className="oc-row">
      <h2>Hotel fees</h2>
      <div className="oc-actions">
        <button type="button" className="oc-button" aria-label="Refresh catalog" disabled={loading} onClick={() => void refresh()}>
          <RefreshCw size={16} aria-hidden/>Refresh
        </button>
        {onEdit && <button type="button" className="oc-button oc-primary" onClick={onEdit}>Haven Money · Rules<ArrowRight size={16} aria-hidden/></button>}
      </div>
    </header>
    <div className="oc-card">
      <div className="oc-row oc-tools">
        <SlidingRail active={status} role="group" aria-label="Fee status">
          {["All", "Active", "Inactive"].map(label => <button key={label} type="button" aria-pressed={status === label.toLowerCase()}
            onClick={() => setStatus(label.toLowerCase())}>{label}</button>)}
        </SlidingRail>
        <HavenSearchInput label="Search fees" placeholder="Fee name or code" value={search} onValueChange={setSearch}/>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading ? <p role="status">Loading catalog…</p> : !error && (rows?.length ? <ul className="oc-lines">
        {rows.map(item => <li key={item.code}>
          <button type="button" className="oc-fee" onClick={() => select(item)}>
            <span><strong>{item.name}</strong><small>{item.code}</small></span>
            <span className="oc-tag" data-tone={item.active ? "green" : "neutral"}>{item.active ? "Active" : "Inactive"}</span>
            <b>{cashMoney(item.unit_amount)}</b><ChevronRight size={17} aria-hidden/>
          </button>
        </li>)}
      </ul> : <div className="oc-row"><p>{data?.length ? "No matching fees." : "No hotel fees yet."}</p>
        {(search || status !== "all") && <button type="button" className="oc-button" onClick={() => { setSearch(""); setStatus("all"); }}>Clear filters</button>}
      </div>)}
    </div>
    {selected && <Modal isOpen className="staff-task-dialog oc-dialog" title={selected.name} description={"Fee " + selected.code}
      onClose={() => select(null)} footer={<div className="staff-task-actions">
        <ModalCloseButton>Done</ModalCloseButton>
        {onEdit && <button type="button" className="btn btn-primary" onClick={() => { select(null); onEdit(); }}>Edit in Haven Money</button>}
      </div>}>
      <div className="oc-stack">
        <ModalRows rows={[["Price per unit", cashMoney(selected.unit_amount)], ["Status", selected.active ? "Active" : "Inactive"]]}/>
        <p>Posted fees keep their original name, quantity, price and tax basis.</p>
      </div>
    </Modal>}
  </section>;
}
