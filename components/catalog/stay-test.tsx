"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import { Check, ChevronRight, CircleAlert, RotateCcw } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { shiftDate } from "@/lib/analytics/types";
import { formatPeso, formatStayDate } from "@/lib/format";
import { isCalendarDate } from "@/lib/input-validation";
import { roomPhotoNeedsDirectUrl, roomPhotosFor } from "@/lib/room-images";
import type { RatePlan } from "@/lib/rate-plans";
import { stayRuleTitle, type StayRule } from "@/lib/stay-rules";
import { dateSpan, type Item } from "./booking-rule-model";
import { estimateStay, sampleStay, type PreviewRoom } from "./stay-estimate";
import "./approval-form.css";
import "./stay-test.css";

type Props = { item: Item; rooms: PreviewRoom[]; items: Item[]; today: string };
const rule = (item: Item): item is StayRule => "kind" in item;
const online = (room: PreviewRoom) => room.active === true && room.base_rate != null;
const exampleRoom = (item: Item, rooms: PreviewRoom[]) => rooms.find(room => online(room) && (!item.room_type_ids || item.room_type_ids.includes(room.id)));

function Cover({ room }: { room: PreviewRoom }) {
  const src = room.cover || roomPhotosFor(undefined, room.name, { localSamples: true })[0];
  return <Image src={src} unoptimized={roomPhotoNeedsDirectUrl(src)} alt="" width={460} height={190} sizes="(max-width: 640px) 90vw, 440px" />;
}

/** A base-rate illustration, never an availability or dated price quote. */
export function StayExample({ item, rooms, items, today, onClick }: Props & { onClick: () => void }) {
  const room = exampleRoom(item, rooms);
  if (!room || !["active", "pending"].includes(item.status)) return null;
  const stay = sampleStay(item, today);
  const result = estimateStay(item, room, today, stay, rule(item) ? items.filter(rule) : [], [], true);
  if ("error" in result || ("code" in item && !result.applied)) return null;
  return <button type="button" className="stay-example" onClick={onClick}>
    <Cover room={room} />
    <span><small>{item.status === "pending" ? "If approved" : "Sample stay"} · {rule(item) ? "Arrival" : "Base rate"}</small>
      <strong>{room.name}</strong><span>{dateSpan(stay.checkIn, stay.checkOut)}</span></span>
    <span className="stay-example-cost">{result.applied > 0 && <del>{formatPeso(result.gross)}</del>}
      <b>{rule(item) ? result.blocked ? "Blocked" : "Allowed" : formatPeso(result.total)}</b></span>
    <ChevronRight size={17} aria-hidden="true" />
  </button>;
}

/** No extra reads on the Brief. Cancel stale plans when changing room type. */
function usePreviewList<T>(url: string | null) {
  const [response, setResponse] = useState<{ url: string; attempt: number; data: T[] | null }>();
  const [attempt, setAttempt] = useState(0);
  const load = useCallback(async (signal: AbortSignal) => {
    if (!url) return;
    try {
      const res = await fetchPublic(url, { cache: "no-store", signal });
      const body = await readResponse(res);
      if (!signal.aborted) setResponse({ url, attempt, data: res.ok && Array.isArray(body.data) ? body.data : null });
    } catch { if (!signal.aborted) setResponse({ url, attempt, data: null }); }
  }, [url, attempt]);
  useInitialLoad(load);
  return {
    data: !url ? [] : url === response?.url && attempt === response.attempt ? response.data : undefined,
    retry: () => setAttempt(count => count + 1),
  };
}

export function StayTest({ item, rooms, today, items, onClose }: Props & { onClose: () => void }) {
  const options = rooms.filter(online);
  return <Modal isOpen className="stay-test-modal" title="Test stay" onClose={onClose} size="lg" confirmDiscard={false}
    description={rule(item) ? stayRuleTitle(item) : item.code} footer={<div className="form-actions"><ModalCloseButton /></div>}>
    {options.length ? <TestForm item={item} rooms={options} today={today} items={items} /> : <p role="status">No published room types to test.</p>}
  </Modal>;
}

function TestForm({ item, rooms, today, items }: Props) {
  const defaults = sampleStay(item, today);
  const first = exampleRoom(item, rooms) ?? rooms[0];
  const [roomId, select] = useState(first.id);
  const [stay, set] = useState(defaults);
  const [preview, show] = useState(true);
  const room = rooms.find(r => r.id === roomId) ?? first;
  const plans = usePreviewList<RatePlan>(`/api/catalog/room-types/${encodeURIComponent(room.id)}/rate-plans`);
  const otherRules = usePreviewList<StayRule>(rule(item) ? null : "/api/catalog/stay-rules");
  const rules = rule(item) ? items.filter(rule) : otherRules.data;
  const result = plans.data && rules && estimateStay(item, room, today, stay, rules, plans.data, preview);
  const pending = item.status === "pending";
  return <div className="stay-test">
    <div className="approval-form">
      <div className="approval-form-grid">
        <label className="form-field-wrapper">Room type
          <select className="form-input" value={room.id} onChange={event => select(event.target.value)}>
            {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="form-field-wrapper">Booking day<input className="form-input" type="date" min={today} value={stay.booking} onChange={event => set({ ...stay, booking: event.target.value })} /></label>
        <label className="form-field-wrapper">Check-in<input className="form-input" type="date" min={stay.booking || today} value={stay.checkIn}
          onChange={event => {
            const checkIn = event.target.value;
            set({ ...stay, checkIn, checkOut: isCalendarDate(checkIn) && checkIn >= stay.checkOut ? shiftDate(checkIn, 1) : stay.checkOut });
          }} /></label>
        <label className="form-field-wrapper">Check-out<input className="form-input" type="date" min={isCalendarDate(stay.checkIn) ? shiftDate(stay.checkIn, 1) : today}
          value={stay.checkOut} onChange={event => set({ ...stay, checkOut: event.target.value })} /></label>
      </div>
      {pending && <div className="stay-test-switch" role="group" aria-label="Compare approval impact">
        <button type="button" aria-pressed={!preview} onClick={() => show(false)}>Current</button>
        <button type="button" aria-pressed={preview} onClick={() => show(true)}>If approved</button>
      </div>}
      {"code" in item && !!item.max_uses_per_guest && <details className="approval-limits"><summary>Account usage</summary>
        <label className="form-field-wrapper">Previous uses<input type="number" className="form-input" min={0} max={1000} value={stay.previousUses}
          onChange={event => set({ ...stay, previousUses: Math.max(0, Math.min(1000, Math.floor(Number(event.target.value)))) })} /></label>
      </details>}
      <small>Online room charge only. Excludes availability and extras.</small>
      <button type="button" className="btn btn-soft" onClick={() => { select(first.id); set(defaults); show(true); }}><RotateCcw size={15} aria-hidden="true" /> Reset stay</button>
    </div>
    <section className="stay-test-bill" aria-label="Estimated room charge">
      <Cover room={room} />
      <div aria-live="polite">
        <strong>{room.name}</strong>
        {plans.data === null || rules === null ? <><p role="alert">Unable to verify rates or stay rules.</p><button className="btn btn-soft" type="button" onClick={() => {
          if (plans.data === null) plans.retry();
          if (rules === null) otherRules.retry();
        }}>Try again</button></> : !result ? <span>Checking rates and stay rules…</span> : "error" in result ? <span>{result.error}</span> : <>
          <span>{dateSpan(stay.checkIn, stay.checkOut)} · {result.rates.length} {result.rates.length === 1 ? "night" : "nights"}</span>
          <div className="stay-test-signal" data-alert={!!result.reason}>
            {result.reason ? <CircleAlert size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
            {result.reason || (rule(item) ? "Arrival allowed." : item.code + (pending ? " would apply." : " applied."))}
          </div>
          <dl><div><dt>Room charge</dt><dd>{formatPeso(result.gross)}</dd></div>
            {result.applied > 0 && <div><dt>Discount</dt><dd>−{formatPeso(result.applied)}</dd></div>}
            <div><dt>Room total</dt><dd><b>{result.blocked ? "Blocked" : formatPeso(result.total)}</b></dd></div>
          </dl>
          <details className="approval-limits"><summary>Nightly rates</summary><dl>
            {result.rates.map(night => <div key={night.date}><dt>{formatStayDate(night.date)}</dt><dd>{formatPeso(night.rate)}</dd></div>)}
          </dl></details>
        </>}
      </div>
    </section>
  </div>;
}
