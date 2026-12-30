"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, CheckCircle2, CirclePause, CircleAlert, Info, Minus, Plus, ReceiptText, RefreshCw, Tag } from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { cashMoney } from "@/lib/cash-shift-display";
import { userMessage } from "@/lib/errors";
import type { HotelFee } from "@/lib/hotel-operations";
import { FeeArt } from "./fee-art";
import { hotelRequest, useHotelResource } from "./hotel-operations-client";
import "./fees.css";

type Quote = { amount: number; version: number; code: string; quantity: number };
type PickerProps = {
  reservationId: string;
  guestName?: string;
  roomNumber?: string;
  reference?: string;
  balance?: number | null;
  credit?: number | null;
  onPosted?: () => void;
  onBusyChange?: (busy: boolean) => void;
  onOpenFolio?: () => void;
};
const endpoint = "/api/staff/hotel-fees";
const staleFee = "This fee changed or is inactive. Refresh the catalog.";
const pendingCharge = "We couldn't confirm the charge. Check the folio before trying again.";

function matches(fee: HotelFee, query: string) {
  return (fee.name + " " + fee.code).toLowerCase().includes(query.trim().toLowerCase());
}

// The operating RPC multiplies the saved two-decimal unit amount before applying guest credit.
function estimate(fee: HotelFee, quantity: string) {
  const count = Number(quantity);
  if (!/^\d+$/.test(quantity) || count < 1 || count > 100) {
    return { error: "Enter a whole number from 1 to 100.", amount: null };
  }
  const amount = Math.round(fee.unit_amount * 100) * count / 100;
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Refresh the catalog to check this price.", amount: null };
  if (amount > 10000000) return { error: "Reduce the quantity to keep this fee within ₱10,000,000.", amount: null };
  return { error: "", amount };
}

function FeeState({ active }: { active: boolean }) {
  const Icon = active ? CheckCircle2 : CirclePause;
  return <span className="fee-state" data-active={active}><Icon size={15} aria-hidden/>{active ? "Active" : "Inactive"}</span>;
}

function FeeKeys({ items, current, pick, disabled, directory }: {
  items: HotelFee[]; current?: string; pick: (fee: HotelFee) => void; disabled?: boolean; directory?: boolean;
}) {
  return <div className="fee-keys">
    {items.map(item => <button key={item.code} type="button" aria-pressed={item.code === current}
      className="fee-key" disabled={disabled} onClick={() => pick(item)} aria-haspopup={!item.active ? "dialog" : undefined}>
      <FeeArt code={item.code} name={item.name}/>
      <strong>{item.name}</strong>
      <span>{cashMoney(item.unit_amount)}</span>
      {directory && <small>{item.code}</small>}
      {!item.active ? <FeeState active={false}/> : item.code === current &&
        <span className="fee-check"><Check size={15} aria-hidden/></span>}
    </button>)}
  </div>;
}

function Empty({ filtered, clear, activeOnly }: { filtered: boolean; clear: () => void; activeOnly?: boolean }) {
  return <div className="fee-empty">
    <Tag size={24} aria-hidden/>
    <p role="status">{filtered ? "No matching fees." : activeOnly ? "No active fees." : "No hotel fees yet."}</p>
    {filtered ? <button type="button" className="fee-action" onClick={clear}>Clear filters</button>
      : <small>The Owner can add fees in Haven Money.</small>}
  </div>;
}

function Quantity({ quantity, onChange, error, disabled }: {
  quantity: string; onChange: (next: string) => void; error: string; disabled?: boolean;
}) {
  const count = Number(quantity);
  return <>
    <div className="fee-line">
      <span>Quantity</span>
      <div className="fee-count">
        <button type="button" aria-label="Decrease quantity" disabled={disabled || !Number.isInteger(count) || count <= 1}
          onClick={() => onChange(String(count - 1))}><Minus size={16} aria-hidden/></button>
        <input aria-label="Quantity" inputMode="numeric" value={quantity} disabled={disabled}
          onChange={e => onChange(e.target.value)} aria-invalid={!!error}/>
        <button type="button" aria-label="Increase quantity" disabled={disabled || !Number.isInteger(count) || count >= 100}
          onClick={() => onChange(String(count + 1))}><Plus size={16} aria-hidden/></button>
      </div>
    </div>
    {error && <p className="fee-error" role="alert">{error}</p>}
  </>;
}

function Amount({ label, value, total }: { label: string; value: number | null; total?: boolean }) {
  return <div className="fee-line" data-total={total}>
    <span>{label}</span><strong>{cashMoney(value)}</strong>
  </div>;
}

function Slip({ title, children }: { title: string; children: ReactNode }) {
  return <div className="fee-slip">
    <div className="fee-line fee-brand"><strong>HAVEN</strong><span>{title}</span></div>
    {children}
  </div>;
}

function Sample({ item }: { item: HotelFee }) {
  const [quantity, count] = useState("1");
  const { amount, error } = estimate(item, quantity);
  return <>
    <Amount label="Price per unit" value={item.unit_amount}/>
    {item.active ? <>
      <Quantity quantity={quantity} onChange={count} error={error}/>
      <Amount label="Sample total" value={amount} total/>
    </> : <p className="fee-muted">Unavailable for new charges.</p>}
  </>;
}

export function HotelFeeCatalog({ onEdit }: { onEdit?: (fee?: HotelFee) => void }) {
  const { data, error, loading, refresh } = useHotelResource<HotelFee[]>(endpoint);
  const [search, setSearch] = useState(""), [status, setStatus] = useState("all");
  const [selected, select] = useState(""), [detail, open] = useState("");
  const preview = useRef<HTMLElement>(null);
  const rows = (data ?? []).filter(item => matches(item, search) &&
    (status === "all" || item.active === (status === "active")));
  const item = rows.find(row => row.code === selected) ?? rows[0];
  const shown = detail && data?.find(row => row.code === detail);

  function pick(fee: HotelFee) {
    select(fee.code);
    if (!fee.active || preview.current && getComputedStyle(preview.current).display === "none") open(fee.code);
  }
  return <section className="fee-counter fee-directory" aria-label="Fee catalog">
    <header className="fee-line">
      <h2>Hotel fees</h2>
      <div className="fee-actions">
        <button type="button" className="fee-action" aria-label="Refresh catalog" title="Refresh catalog"
          disabled={loading} onClick={() => void refresh()}><RefreshCw size={17} aria-hidden/></button>
        {onEdit && <button type="button" className="fee-action main" onClick={() => onEdit()}>
          Haven Money · Rules<ArrowRight size={16} aria-hidden/>
        </button>}
      </div>
    </header>
    {error ? <p className="fee-error" role="alert">{error}</p>
      : loading ? <p role="status">Loading catalog…</p>
      : <div className="fee-layout">
        <div className="fee-stack">
          <div className="fee-tools">
            <HavenSearchInput label="Search fees" placeholder="Fee name or code" value={search} onValueChange={setSearch} debounceMs={0}/>
            <SlidingRail active={status} role="group" aria-label="Fee status">
              {["All", "Active", "Inactive"].map(label => <button key={label} type="button" aria-pressed={status === label.toLowerCase()}
                onClick={() => setStatus(label.toLowerCase())}>{label}</button>)}
            </SlidingRail>
          </div>
          {item ? <FeeKeys items={rows} current={item.code} pick={pick} directory/>
            : <Empty filtered={!!(search || status !== "all")} clear={() => { setSearch(""); setStatus("all"); }}/>}
        </div>
        {item && <aside className="fee-preview" ref={preview} aria-label="Selected fee">
          <Slip title="Fee preview">
            <div className="fee-choice">
              <FeeArt code={item.code} name={item.name}/>
              <div><h3>{item.name} · {item.code}</h3><FeeState active={item.active}/></div>
            </div>
            <Sample key={item.code} item={item}/>
            <button className="fee-action" type="button" aria-haspopup="dialog" onClick={() => open(item.code)}>
              <Info size={16} aria-hidden/>Fee details
            </button>
            {onEdit && <button type="button" className="fee-action main" onClick={() => onEdit(item)}>
              Edit in Haven Money<ArrowRight size={16} aria-hidden/>
            </button>}
          </Slip>
        </aside>}
      </div>}
    {shown && <Modal isOpen className="staff-task-dialog fee-detail-dialog" size="sm" title={shown.name}
      description={"Fee " + shown.code} onClose={() => open("")} footer={<div className="staff-task-actions">
        <ModalCloseButton>Done</ModalCloseButton>
        {onEdit && <button type="button" className="btn btn-primary" onClick={() => { open(""); onEdit(shown); }}>Edit in Haven Money</button>}
      </div>}>
      <div className="fee-counter fee-sheet">
        <div className="fee-hero"><FeeArt name={shown.name} code={shown.code}/><FeeState active={shown.active}/></div>
        <Sample item={shown}/>
        <p className="fee-muted">Posted fees keep their original name, quantity, price and tax basis.</p>
      </div>
    </Modal>}
  </section>;
}

function CurrentBalance({ balance, credit, amount }: Pick<PickerProps, "balance" | "credit"> & { amount: number | null }) {
  if (balance == null || !Number.isFinite(balance) || balance < 0) return <p className="fee-muted">Balance unavailable</p>;
  const knownCredit = credit != null && Number.isFinite(credit) && credit >= 0;
  const net = knownCredit && amount != null
    ? (Math.round(balance * 100) - Math.round(credit * 100) + Math.round(amount * 100)) / 100
    : null;
  return <>
    {(!knownCredit || !credit || balance > 0) && <Amount label="Current balance" value={balance}/>}
    {knownCredit && credit > 0 && <Amount label="Guest credit" value={credit}/>}
    {net !== null && <Amount label={net < 0 ? "Estimated credit after posting" : "Estimated balance after posting"} value={Math.abs(net)}/>}
  </>;
}

export default function HotelFeePicker(props: PickerProps) {
  return <ChargeCounter key={props.reservationId} {...props}/>;
}

function ChargeCounter({ reservationId, guestName, roomNumber, reference, balance, credit,
  onPosted, onBusyChange, onOpenFolio }: PickerProps) {
  const { data, error: loadError, loading, refresh } = useHotelResource<HotelFee[]>(endpoint);
  const [search, query] = useState("");
  const [code, select] = useState(""), [quantity, count] = useState("1");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [posted, setPosted] = useState<{ name: string; quantity: number; amount: number } | null>(null);
  const retry = useRef<{ signature: string; key: string } | null>(null);
  const locked = useRef(false);
  const receipt = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const items = (data ?? []).filter(item => item.active);
  const rows = items.filter(item => matches(item, search));
  const fee = items.find(item => item.code === code);
  const draft = fee ? estimate(fee, quantity) : null;
  const units = Number(quantity);
  const confirmed = quote && fee && quote.code === fee.code && quote.version === fee.version && quote.quantity === units;
  const amount = confirmed ? quote.amount : draft?.amount ?? null;
  const identify = [roomNumber && "Room " + roomNumber, guestName].filter(Boolean).join(" · ");

  function reset() {
    setQuote(null);
    setPosted(null);
    setError("");
  }
  function choose(item?: HotelFee) {
    if (locked.current) return;
    reset();
    select(item?.code ?? "");
    count("1");
    requestAnimationFrame(() => {
      const target = item ? receipt.current : grid.current;
      if (target && target.getBoundingClientRect().width > 0) target.focus();
    });
  }
  function lock(value: boolean) {
    locked.current = value;
    setBusy(value);
    onBusyChange?.(value);
  }
  async function review() {
    if (!fee || locked.current || draft?.amount == null) return;
    lock(true);
    reset();
    try {
      const result = await hotelRequest<Quote>("/api/front-desk/fees/quote", {
        feeCode: fee.code, quantity: units, catalogVersion: fee.version, idempotencyKey: crypto.randomUUID(),
      });
      if (!result || result.code !== fee.code || result.version !== fee.version ||
          result.quantity !== units || result.amount !== draft.amount) {
        setError(staleFee);
        return;
      }
      setQuote(result);
      receipt.current?.focus();
    } catch (e) {
      setError(userMessage(e, "Unable to confirm this fee. Refresh the catalog and try again."));
    } finally { lock(false); }
  }

  async function post() {
    if (!confirmed || !fee || locked.current) return;
    lock(true);
    setError("");
    const payload = { feeCode: quote.code, quantity: quote.quantity, catalogVersion: quote.version };
    const signature = JSON.stringify([reservationId, payload]);
    try {
      if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
      const result = await hotelRequest<{chargeId: string; amount: number}>(
        "/api/front-desk/reservations/" + encodeURIComponent(reservationId) + "/charge",
        { ...payload, idempotencyKey: retry.current.key });
      if (!result?.chargeId || result.amount !== quote.amount) {
        setError(pendingCharge);
        return;
      }
      retry.current = null;
      setPosted({ name: fee.name, quantity: quote.quantity, amount: result.amount });
      setQuote(null);
      select("");
      count("1");
      query("");
    } catch (e) {
      const message = userMessage(e, pendingCharge);
      setError(message);
      if (message === staleFee) setQuote(null);
      return;
    } finally { lock(false); }
    onPosted?.();
  }

  function reload() {
    if (locked.current) return;
    choose();
    void refresh();
  }
  const openBill = onOpenFolio && <button type="button" className="fee-action" onClick={onOpenFolio} disabled={busy}>
    <ReceiptText size={17} aria-hidden/>Open folio
  </button>;
  const refreshButton = <button type="button" className="fee-action" onClick={reload} disabled={loading || busy}>
    <RefreshCw size={16} aria-hidden/>Refresh fees
  </button>;

  return <section className="fee-counter fee-picking" aria-label="Hotel fee">
    {posted ? <div className="fee-success">
      <Slip title="Guest folio">
        <div className="fee-done"><CheckCircle2 size={24} aria-hidden/><strong role="status">Fee posted to the folio.</strong></div>
        {identify && <strong>{identify}</strong>}
        <Amount label={posted.name + " × " + posted.quantity} value={posted.amount} total/>
        {openBill}
        <button type="button" className="fee-action" onClick={reload}>Add another fee</button>
      </Slip>
    </div> : loading ? <p role="status">Loading fee catalog…</p>
      : loadError ? <div className="fee-stack"><p role="alert" className="fee-error">{loadError}</p>{refreshButton}</div>
      : <div className="fee-layout" data-selected={!!fee}>
        <div className="fee-stack fee-board" tabIndex={-1} ref={grid}>
          <div className="fee-tools">
            <HavenSearchInput label="Search fees" placeholder="Fee name or code" value={search} onValueChange={query} debounceMs={0}/>
            {refreshButton}
          </div>
          {rows.length ? <FeeKeys items={rows} current={code} pick={choose} disabled={busy}/>
            : <Empty activeOnly filtered={!!search} clear={() => query("")}/>}
        </div>
        <div className="fee-charge" tabIndex={-1} ref={receipt}>
          <Slip title={confirmed ? "Review fee" : "Guest folio"}>
            {identify && <div className="fee-stay"><strong>{identify}</strong>{reference && <small>{reference}</small>}</div>}
            {fee && draft ? <>
              <div className="fee-choice">
                <FeeArt name={fee.name} code={fee.code}/>
                <div><h3>{fee.name}{confirmed ? " × " + units : ""}</h3>
                  <small>{cashMoney(fee.unit_amount)} per unit</small>
                </div>
              </div>
              <Quantity quantity={quantity} disabled={busy} error={draft.error}
                onChange={next => { count(next); reset(); }}/>
              <Amount label="Fee total" value={amount} total/>
            </> : items.length > 0 && <p className="fee-muted">Choose a fee to preview the charge.</p>}
            <CurrentBalance balance={balance} credit={credit} amount={amount}/>
            {!!confirmed && <small>Tax follows the reservation’s saved policy.</small>}
            {error && <p className="fee-error" role="alert"><CircleAlert size={17} aria-hidden/>{error}</p>}
            {fee && (confirmed
              ? <button className="fee-action main" type="button" disabled={busy} onClick={() => void post()}>
                  {busy ? "Posting…" : "Post quoted fee"}<Check size={17} aria-hidden/>
                </button>
              : <button className="fee-action main" type="button" disabled={busy || amount === null || error === staleFee}
                  onClick={() => void review()}>{busy ? "Checking…" : "Review fee"}<ArrowRight size={17} aria-hidden/></button>)}
            {error === staleFee && <div className="fee-compact">{refreshButton}</div>}
            {fee && <button className="fee-action fee-compact" type="button" disabled={busy} onClick={() => choose()}>Change fee</button>}
            {openBill}
          </Slip>
        </div>
      </div>}
  </section>;
}
