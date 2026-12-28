"use client";

import { useRef, useState } from "react";
import { ArrowRightLeft, Check, Fingerprint, Info, RefreshCw, ShieldCheck } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalChange, ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { userMessage } from "@/lib/errors";
import type { DuplicateCandidate } from "@/lib/guest-duplicates";
import { guestMergeFields, type GuestMergeField, type GuestMergeFieldChoices, type GuestMergePreview } from "@/lib/guest-merge";
import { hotelRequest, useHotelResource } from "./hotel-operations-client";
import { OperationsConfirm } from "./operations-confirm";
import "./operation-closing.css";

const fieldLabels: Record<GuestMergeField, string> = {
  name: "Display name", first_name: "First name", last_name: "Last name", email: "Email",
  phone: "Phone", nationality: "Nationality", address: "Address", preferences: "Preferences",
  special_requests: "Special handling notes",
};
const initialChoices: GuestMergeFieldChoices = {
  name: "survivor", first_name: "survivor", last_name: "survivor", email: "survivor",
  phone: "survivor", nationality: "survivor", address: "survivor",
  preferences: "survivor", special_requests: "survivor",
};
const decisions = { needs_identity_review: "Needs identity review", dismissed: "Dismissed", do_not_merge: "Keep separate" };
const status = (key: string | null) => key ? decisions[key as keyof typeof decisions] ?? key.replaceAll("_", " ") : "Awaiting review";
const showValue = (value: string | null) => value?.trim() || "Not provided";
type RecordName = DuplicateCandidate["guests"][number];
type DialogActions = { close: () => void; saved: (notice: string) => void };

function GuestName({ guest, detailed = false }: { guest: RecordName; detailed?: boolean }) {
  return <div className="oc-guest">
    <ProfilePhoto guestId={guest.id} size={38}/>
    <div><strong>{guest.name}</strong>{(detailed || guest.id.length <= 14) && <small>{guest.id}</small>}</div>
  </div>;
}

function Evidence({ pair }: { pair: DuplicateCandidate }) {
  return <div className="oc-evidence">
    <strong>{pair.reason}</strong>
    <small>{pair.evidence}</small>
    {pair.protected && <small className="oc-protected"><ShieldCheck size={16} aria-hidden/>Login ownership is protected</small>}
  </div>;
}

function ReviewDialog({ pair, close, saved }: DialogActions & { pair: DuplicateCandidate }) {
  const [decision, setDecision] = useState(pair.decision ?? "needs_identity_review");
  const [reason, write] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const valid = reason.trim().length >= 3 && Object.hasOwn(decisions, decision);
  async function review() {
    if (busy || !valid) return;
    setBusy(true);
    setError("");
    try {
      await hotelRequest("/api/staff/guests/duplicates", { pairKey: pair.pairKey, decision, reason: reason.trim() });
      saved("Identity review recorded.");
    } catch (e) {
      setError(userMessage(e, "Unable to save this identity review."));
      setBusy(false);
    }
  }
  return <Modal isOpen className="staff-task-dialog oc-dialog" title="Review pair" onClose={() => !busy && close()}
    closeOnOverlayClick={false} showCloseButton={!busy} closeOnEscape={!busy}
    unsaved={decision !== (pair.decision ?? "needs_identity_review") || !!reason}
    footer={<div className="staff-task-actions">
      <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>
      <button type="button" className="btn btn-primary" onClick={() => void review()} disabled={!valid || busy}>{busy ? "Saving…" : "Record review"}</button>
    </div>}>
    <div className="oc-stack">
      <div className="oc-pair">{pair.guests.map(g => <GuestName key={g.id} guest={g} detailed/>)}</div>
      <Evidence pair={pair}/>
      <div role="group" aria-label="Review decision" className="oc-decisions">
        {Object.entries(decisions).map(([value, label]) => <button type="button" key={value} aria-pressed={decision === value}
          disabled={busy} onClick={() => setDecision(value)}>{decision === value && <Check size={16} aria-hidden/>}{label}</button>)}
      </div>
      <label className="oc-input">Evidence and reason
        <textarea rows={3} required minLength={3} maxLength={500} disabled={busy} value={reason} onChange={e => write(e.target.value)}/>
      </label>
      <p className="oc-subtle">This records a decision. Both profiles stay separate.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  </Modal>;
}

type MergeIDs = { sourceId: string; survivorId: string };
const sides = ["source", "survivor"] as const;
const sideLabels = { source: "Joining record", survivor: "Record kept" };

function MergeDialog({ initial, close, saved }: DialogActions & { initial: MergeIDs }) {
  const [ids, edit] = useState(initial);
  const [preview, setPreview] = useState<GuestMergePreview | null>(null);
  const [choices, choose] = useState(initialChoices);
  const [reason, write] = useState("");
  const [reviewed, tick] = useState(false);
  const [confirm, ask] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ body: string; key: string } | null>(null);
  const sourceId = ids.sourceId.trim(), survivorId = ids.survivorId.trim();
  const valid = !!sourceId && !!survivorId && sourceId !== survivorId;
  const ready = preview?.canMerge && reviewed && reason.trim().length >= 3;
  const body = useRef<HTMLDivElement>(null);
  function showTop() {
    const section = body.current;
    if (section?.parentElement) section.parentElement.scrollTop = 0;
    section?.focus({ preventScroll: true });
  }
  async function load() {
    if (busy || !valid) return;
    setBusy(true);
    tick(false);
    setError("");
    try {
      const result = await hotelRequest<GuestMergePreview>("/api/staff/guests/merge/preview", { sourceId, survivorId });
      setPreview(result);
      showTop();
    } catch (e) {
      setError(userMessage(e, "Unable to prepare this merge preview."));
      setPreview(null);
      showTop();
    } finally {
      setBusy(false);
    }
  }
  function editIDs() {
    setPreview(null);
    setError("");
    tick(false);
    showTop();
  }
  function changeIDs(next: MergeIDs) {
    edit(next);
    choose(initialChoices);
    write("");
    setError("");
  }
  async function merge() {
    if (busy || !preview || !ready) return;
    ask(false);
    setBusy(true);
    setError("");
    const payload = {
      sourceId: preview.source.id, survivorId: preview.survivor.id, fieldChoices: choices,
      reason: reason.trim(), fingerprint: preview.fingerprint,
    };
    const serialized = JSON.stringify(payload);
    if (retry.current?.body !== serialized) retry.current = { body: serialized, key: crypto.randomUUID() };
    try {
      await hotelRequest("/api/staff/guests/merge", { ...payload, idempotencyKey: retry.current.key });
      saved(`Guest profile ${payload.sourceId} was merged into ${payload.survivorId}.`);
    } catch (e) {
      setError(userMessage(e, "Unable to merge these guest profiles."));
      setBusy(false);
      showTop();
    }
  }
  const linked = (side: typeof sides[number]) => Object.entries(preview?.referenceCounts ?? {})
    .filter(([, counts]) => counts[side] > 0).map(([name, counts]) => `${name.replaceAll("_", " ")} · ${counts[side]}`);
  return <Modal isOpen className="staff-task-dialog oc-dialog" title={preview ? "Merge preview" : "Compare guest IDs"}
    size={preview ? "lg" : "md"} onClose={() => !busy && close()} showCloseButton={!busy} closeOnEscape={!busy}
    closeOnOverlayClick={false} unsaved={!!reason || reviewed || choices !== initialChoices}
    footer={<div className="staff-task-actions">
      {preview ? <button type="button" className="btn btn-soft" disabled={busy} onClick={editIDs}>Back</button> : <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
      {!preview ? <button type="button" className="btn btn-primary" disabled={busy || !valid} onClick={() => void load()}>{busy ? "Checking…" : "Load merge preview"}</button>
        : preview.canMerge ? <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={() => ask(true)}>{busy ? "Working…" : "Review result"}</button>
        : <ModalCloseButton disabled={busy}>Done</ModalCloseButton>}
    </div>}>
    <div ref={body} className="oc-stack" tabIndex={-1}>
      {error && <p role="alert">{error}</p>}
      {!preview ? <>
        <label className="oc-input">Source guest ID
          <input maxLength={100} disabled={busy} value={ids.sourceId} onChange={e => changeIDs({ ...ids, sourceId: e.target.value })}/>
        </label>
        <button type="button" className="oc-button oc-swap" disabled={busy} onClick={() => changeIDs({ sourceId: ids.survivorId, survivorId: ids.sourceId })}>
          <ArrowRightLeft size={16} aria-hidden/>Swap guest IDs
        </button>
        <label className="oc-input">Surviving guest ID
          <input maxLength={100} disabled={busy} value={ids.survivorId} onChange={e => changeIDs({ ...ids, survivorId: e.target.value })}/>
        </label>
        {sourceId && sourceId === survivorId && <p role="alert">Choose two different profiles.</p>}
        <p className="oc-subtle">The source joins the surviving record. Preview checks login ownership, loyalty, previous merges and linked records.</p>
      </> : <>
        <div className="oc-pair">{sides.map(side => <div className="oc-profile" key={side}>
          <small>{sideLabels[side]}</small>
          <GuestName guest={preview[side]} detailed/>
          <small>{showValue(preview[side].email)} · {showValue(preview[side].phone)}</small>
        </div>)}</div>
        {(!preview.canMerge || preview.blockingReasons.length > 0) && <div role="alert">
          <strong>This pair cannot be merged.</strong>
          {preview.blockingReasons.map(reason => <p key={reason}>{reason}</p>)}
        </div>}
        <details className="oc-details">
          <summary>Linked records and flags</summary>
          {preview.reviewDecision && <p>Previous review · {status(preview.reviewDecision)}</p>}
          {sides.map(side => <div key={side}><strong>{sideLabels[side]} · {preview.activeFlags[side]} active flags</strong>
            <p>{linked(side).join(" · ") || "No linked records"}</p></div>)}
          <p>Flags keep their original IDs and apply through the surviving profile.</p>
        </details>
        <div className="oc-row"><strong>{preview.canMerge ? "Select the values to keep." : "Profile values"}</strong>
          <button type="button" className="oc-button" disabled={busy} onClick={() => void load()}><RefreshCw size={16} aria-hidden/>Refresh merge preview</button>
        </div>
        <div className="oc-choices">{guestMergeFields.map(field => <div className="oc-choice" key={field} role="group" aria-label={fieldLabels[field]}>
          <strong>{fieldLabels[field]}</strong>
          {sides.map(side => <button type="button" key={side} aria-pressed={choices[field] === side}
            aria-label={sideLabels[side] + " · " + fieldLabels[field] + " · " + showValue(preview.fields[field][side])}
            disabled={busy || !preview.canMerge} onClick={() => { tick(false); choose({ ...choices, [field]: side }); }}>
            {showValue(preview.fields[field][side])}{choices[field] === side && <Check size={16} aria-hidden/>}
          </button>)}
        </div>)}</div>
        {preview.canMerge && <>
          <label className="oc-input">Merge reason and identity evidence
            <textarea required rows={3} disabled={busy} minLength={3} maxLength={1000} value={reason} onChange={e => { tick(false); write(e.target.value); }}/>
          </label>
          <label className="oc-check"><input type="checkbox" disabled={busy} checked={reviewed} onChange={e => tick(e.target.checked)}/>
            I verified the two records refer to the same person and reviewed each selected field.</label>
        </>}
        {confirm && preview.canMerge && <OperationsConfirm title="Merge these guest records?" action="Merge records" cancel={() => ask(false)} confirm={() => void merge()}
          aside={<><h3>Resulting guest record</h3><ModalRows rows={guestMergeFields.map(field => [fieldLabels[field], showValue(preview.fields[field][choices[field]])])}/></>}>
          <ModalChange before={{ label: "Joining record", value: preview.source.name, text: preview.source.id }}
            after={{ label: "Record kept", value: preview.survivor.name, text: preview.survivor.id }}/>
          <ModalNote title="Your reason">{reason}</ModalNote>
          <ModalNote tone="warn" title="Historical links stay intact">Login accounts and loyalty balances do not move.</ModalNote>
        </OperationsConfirm>}
      </>}
    </div>
  </Modal>;
}

export default function GuestDuplicatesPanel({ focusId = "" }: { focusId?: string }) {
  const { data: items, error, loading, refresh } = useHotelResource<DuplicateCandidate[]>("/api/staff/guests/duplicates");
  const [selected, select] = useState(focusId);
  const [ids, compare] = useState<MergeIDs | null>(null);
  const [notice, notify] = useState("");
  const pair = items?.find(item => item.pairKey === selected);
  function close() {
    compare(null);
    select("");
  }
  function saved(message: string) {
    close();
    notify(message);
    void refresh();
  }
  return <section className="oc-section" aria-label="Guest identity review">
    <header className="oc-row">
      <h2>Guest identity review</h2>
      <div className="oc-actions">
        <button type="button" className="oc-button" aria-label="Refresh candidates" disabled={loading} onClick={() => { notify(""); void refresh(); }}>
          <RefreshCw size={16} aria-hidden/>Refresh
        </button>
        <button type="button" className="oc-button oc-primary" onClick={() => compare({ sourceId: "", survivorId: "" })}>
          <Fingerprint size={17} aria-hidden/>Compare by ID
        </button>
      </div>
    </header>
    <p className="oc-note"><Info size={17} aria-hidden/>Shared contact details are a reason to check. Verify the person before merging.</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p className="oc-note" role="status">{notice}</p>}
    {loading ? <p role="status">Checking candidate records…</p> : !error && (items?.length ? <ul className="oc-candidates">
      {items.map(item => <li key={item.pairKey} className="oc-card oc-candidate">
        <div>
          <span className="oc-tag" data-tone={item.decision === "dismissed" || item.decision === "do_not_merge" ? "green" : "amber"}>
            {item.decision === "dismissed" || item.decision === "do_not_merge" ? <ShieldCheck size={15} aria-hidden/> : <Fingerprint size={15} aria-hidden/>}
            {status(item.decision)}
          </span>
          <Evidence pair={item}/>
        </div>
        {item.guests.map(g => <GuestName guest={g} key={g.id}/>)}
        <div className="oc-actions">
          <button type="button" className="oc-button" onClick={() => select(item.pairKey)}>Review pair</button>
          <button type="button" className="oc-button" onClick={() => compare({ sourceId: item.guests[1].id, survivorId: item.guests[0].id })}>Preview merge</button>
        </div>
      </li>)}
    </ul> : <p className="oc-card">No matching contact details. You can still compare two guest IDs.</p>)}
    {!loading && !error && pair && <ReviewDialog pair={pair} close={close} saved={saved}/>}
    {ids && <MergeDialog initial={ids} close={close} saved={saved}/>}
  </section>;
}
