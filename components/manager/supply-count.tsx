"use client";

import { useEffect, useRef, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { QuantityStepper } from "@/components/manager/quantity-stepper";
import { SupplyIcon } from "@/components/manager/supply-icon";
import type { StockChange } from "@/components/manager/use-stock-movement";
import { userMessage } from "@/lib/errors";
import { amount, parseQuantity, plural, signed, type Supply } from "@/lib/supplies";

/** `quantity` and `version` are the balance the person saw when they started typing. A later refresh never replaces them. */
type Counted = { value: string; quantity: number; version: string };
export type CountDraft = { counted: Record<string, Counted>; at: number; reason: string; place: string };
export const newCount = (): CountDraft => ({ counted: {}, at: 0, reason: "Physical count", place: "Storeroom" });
export const countedTotal = (draft?: CountDraft) => Object.values(draft?.counted ?? {}).filter(item => parseQuantity(item.value) !== null).length;

/** One supply at a time, in shelf order. Nothing is saved until the differences are reviewed. */
export function SupplyCount({ items, draft, onChange, onLeave, onDone, save, reload }: {
  items: Supply[]; draft: CountDraft; onChange: (next: (draft: CountDraft) => CountDraft) => void; onLeave: () => void;
  onDone: (saved: number) => void; save: (change: StockChange) => Promise<number>; reload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [savedCount, setSavedCount] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const shelf = [...items].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const { counted, at } = draft;
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [at]);

  const read = (item: Supply) => {
    const entry = counted[item.id], value = entry ? parseQuantity(entry.value) : null;
    if (!entry || value === null) return null;
    const gap = Number((value - entry.quantity).toFixed(2));
    return { value, gap, version: entry.version, before: entry.quantity, moved: gap !== 0 && entry.version !== item.updated_at };
  };
  const done = shelf.filter(read).length;
  const differences = shelf.flatMap(item => { const result = read(item); return result?.gap ? [{ item, ...result }] : []; });
  const ready = differences.filter(row => !row.moved), moved = differences.filter(row => row.moved);
  const item = shelf[at], result = item && read(item), entry = item && counted[item.id];

  const go = (next: number) => onChange(all => ({ ...all, at: Math.min(shelf.length, Math.max(0, next)) }));
  const clear = (id: string) => onChange(all => { const rest = { ...all.counted }; delete rest[id]; return { ...all, counted: rest }; });
  function type(target: Supply, value: string) {
    if (value === "") { clear(target.id); return; }
    onChange(all => ({ ...all, counted: { ...all.counted, [target.id]: { ...(all.counted[target.id] ?? { quantity: target.quantity, version: target.updated_at }), value } } }));
  }
  function same(target: Supply) {
    onChange(all => ({ ...all, at: all.at + 1, counted: { ...all.counted, [target.id]: { value: String(target.quantity), quantity: target.quantity, version: target.updated_at } } }));
  }
  function again(target: Supply) { clear(target.id); setFailed(all => { const rest = { ...all }; delete rest[target.id]; return rest; }); go(shelf.indexOf(target)); }
  async function finish() {
    if (busy) return;
    if (!ready.length) { onDone(savedCount); return; }
    setBusy(true); setFailed({});
    const problems: Record<string, string> = {};
    let saved = 0;
    // One at a time: each correction is its own record, and one refusal must not hide the others.
    for (const row of ready) {
      try {
        await save({ itemId: row.item.id, kind: "count", quantity: row.value, expectedUpdated: row.version, reason: draft.reason.trim(), reference: draft.place.trim() });
        saved++;
        clear(row.item.id);
      } catch (error) { problems[row.item.id] = userMessage(error, "Save unavailable. Keep your entries and retry."); }
    }
    setBusy(false); setFailed(problems); setSavedCount(total => total + saved); reload();
    if (!Object.keys(problems).length && !moved.length) onDone(savedCount + saved);
  }
  const badReason = draft.reason.trim().length < 3, badPlace = !draft.place.trim();

  return <>
    <section className="gv-hero hp-count-hero" aria-label="Count progress"><div><p className="gv-total">{done}<span>of {shelf.length} counted</span></p>
      <button className="si-button" onClick={onLeave} disabled={busy}>Back to supplies</button></div>
      <div className="hp-progress" aria-hidden="true">{shelf.map((row, index) => { const state = read(row); return <i key={row.id} data-state={index === at ? "here" : state ? state.gap ? "diff" : "same" : undefined} />; })}</div></section>
    <div className="hp-count">
      {item ? <section className="si-box hp-card" aria-label="Count this supply">
        <span className="gv-chip" data-tone="blue"><SupplyIcon item={item} size={26} /></span>
        <h2 ref={heading} tabIndex={-1}>{item.name}</h2>
        <p className="hp-ask">The system says {amount(entry?.quantity ?? item.quantity)} {item.unit}. How many are on the shelf?</p>
        {result?.moved ? <div className="hp-moved" role="alert"><strong>The balance changed after you counted</strong><p>It is now {amount(item.quantity)} {item.unit}. Count it again so the correction is right.</p>
          <button className="si-button" onClick={() => again(item)}>Count again</button></div>
          : <QuantityStepper label="Counted" value={entry?.value ?? ""} from={item.quantity} onChange={value => type(item, value)} onEnter={() => { if (result) go(at + 1); }} describedBy="hp-gap" invalid={!!entry && !result} />}
        <p id="hp-gap" className="hp-gap" aria-live="polite">{!entry ? "Type what you see" : !result ? "Use a number with up to 2 decimals" : result.gap ? `${signed(result.gap)} compared with the system` : "Matches the system"}</p>
        <div className="hp-steps"><button className="si-button primary" disabled={!result} onClick={() => go(at + 1)}>Next supply</button>
          {!entry && <button className="si-button" onClick={() => same(item)}>Same, {amount(item.quantity)}</button>}
          {!result && <button className="si-button" onClick={() => go(at + 1)}>Skip</button>}</div>
      </section> : <section className="si-box hp-card" aria-label="Review the count">
        <span className="gv-chip" data-tone={differences.length ? "amber" : "green"}><ClipboardCheck size={26} aria-hidden /></span>
        <h2 ref={heading} tabIndex={-1}>{differences.length ? `${plural(differences.length, "difference")} to review` : done ? "Everything you counted matches" : "Nothing counted yet"}</h2>
        <p className="hp-ask">{ready.length ? "Saving corrects these balances and records your name." : moved.length ? "Count these again before saving." : done < shelf.length ? "Supplies you skipped keep their balance." : "No balance needs a correction."}</p>
        {differences.length > 0 && <ul className="hp-diffs">{differences.map(row => <li key={row.item.id}><strong>{row.item.name}</strong><b>{signed(row.gap)}</b>
          <small>System {amount(row.before)}, counted {amount(row.value)} {row.item.unit}</small>
          {(row.moved || failed[row.item.id]) && <p role="alert">{row.moved ? "The balance changed after you counted." : failed[row.item.id]} <button className="si-link" onClick={() => again(row.item)}>Count again</button></p>}</li>)}</ul>}
        {ready.length > 0 && <div className="hp-why"><label>Place<input value={draft.place} maxLength={120} disabled={busy} aria-invalid={badPlace || undefined} onChange={event => { const place = event.target.value; onChange(all => ({ ...all, place })); }} /></label>
          <label>Reason<input value={draft.reason} maxLength={500} disabled={busy} aria-invalid={badReason || undefined} onChange={event => { const reason = event.target.value; onChange(all => ({ ...all, reason })); }} /></label></div>}
        <div className="hp-steps">{(ready.length > 0 || !moved.length) && <button className="si-button primary" disabled={busy || (ready.length > 0 && (badReason || badPlace))} onClick={() => void finish()}>{busy ? "Saving…" : ready.length ? `Save ${plural(ready.length, "correction")}` : "Finish"}</button>}
          {done < shelf.length && <button className="si-button" disabled={busy} onClick={() => go(shelf.findIndex(row => !read(row)))}>Count the rest</button>}</div>
      </section>}
      <section className="si-box hp-tally" aria-labelledby="hp-tally"><h2 id="hp-tally">This count</h2><ul>{shelf.map((row, index) => { const state = read(row); return <li key={row.id}>
        <button aria-current={index === at ? "step" : undefined} disabled={busy} onClick={() => go(index)}><span>{row.name}</span>
          <small data-state={state ? state.gap ? "diff" : "same" : undefined}>{!state ? "Not counted" : state.moved ? "Count again" : state.gap ? signed(state.gap) : "Matches"}</small></button></li>; })}</ul>
        {at < shelf.length && done > 0 && <button className="si-button hp-review" onClick={() => go(shelf.length)}>Review and finish</button>}</section>
    </div>
  </>;
}
