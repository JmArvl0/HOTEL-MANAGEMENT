"use client";

import { useRef, useState } from "react";
import { ArrowLeftRight, ArrowRightLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Fingerprint, RefreshCw, UsersRound } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { userMessage } from "@/lib/errors";
import type { DuplicateCandidate } from "@/lib/guest-duplicates";
import { guestMergeFields, type GuestMergeFieldChoices, type GuestMergePreview } from "@/lib/guest-merge";
import { hotelRequest, useHotelResource } from "./hotel-operations-client";
import {
  ChoosePair, Comparison, Evidence, LinkedRecords, People, decisions, fieldLabels, loadPreview,
  showValue, sideLabels, sides, type MergeIDs,
} from "./guest-identity-compare";
import "./staff-task-dialog.css";
import "./guest-identity.css";

const initialChoices: GuestMergeFieldChoices = {
  name: "survivor", first_name: "survivor", last_name: "survivor", email: "survivor",
  phone: "survivor", nationality: "survivor", address: "survivor",
  preferences: "survivor", special_requests: "survivor",
};
type DialogActions = { close: () => void; saved: (notice: string) => void };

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
  return <Modal isOpen className="staff-task-dialog gi-dialog" title="Review pair" onClose={() => !busy && close()}
    closeOnOverlayClick={false} showCloseButton={!busy} closeOnEscape={!busy}
    unsaved={decision !== (pair.decision ?? "needs_identity_review") || !!reason}
    footer={<div className="staff-task-actions">
      <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>
      <button type="button" className="btn btn-primary" onClick={() => void review()} disabled={!valid || busy}>{busy ? "Saving…" : "Record review"}</button>
    </div>}>
    <div className="gi-stack">
      <People guests={pair.guests}/>
      <Evidence pair={pair}/>
      <div role="group" aria-label="Review decision" className="gi-decisions">
        {Object.entries(decisions).map(([value, label]) => <button type="button" key={value} aria-pressed={decision === value}
          disabled={busy} onClick={() => setDecision(value)}>{decision === value && <Check size={16} aria-hidden/>}{label}</button>)}
      </div>
      <label className="gi-input">Evidence and reason
        <textarea rows={3} required minLength={3} maxLength={500} disabled={busy} value={reason} onChange={e => write(e.target.value)}/>
      </label>
      <p className="gi-subtle">{decision === "needs_identity_review" ? "Both profiles stay separate and remain in review." : "Merging stays blocked until a fresh review."}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  </Modal>;
}

type MergeRequest = { ids: MergeIDs; data: GuestMergePreview | null };

function MergeDialog({ request, close, saved }: DialogActions & { request: MergeRequest }) {
  const [ids, edit] = useState(request.ids);
  const [preview, setPreview] = useState(request.data);
  const [choices, choose] = useState(initialChoices);
  const [reason, write] = useState("");
  const [reviewed, tick] = useState(false);
  const [confirm, ask] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ body: string; key: string } | null>(null);
  const sourceId = ids.sourceId.trim(), survivorId = ids.survivorId.trim();
  const valid = !!sourceId && !!survivorId && sourceId !== survivorId;
  const eligible = preview?.canMerge && preview.blockingReasons.length === 0;
  const ready = eligible && reviewed && reason.trim().length >= 3;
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
      const result = await loadPreview({ sourceId, survivorId });
      if (preview && preview.fingerprint !== result.fingerprint) choose(initialChoices);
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
    if (busy || !preview || !ready || !confirm) return;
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
      tick(false);
      setError(userMessage(e, "Unable to merge these guest profiles."));
      setBusy(false);
      showTop();
    }
  }
  const title = !preview ? "Compare guest IDs" : confirm ? "Merge these guest records?" : "Merge preview";
  const profiles = preview && <People guests={sides.map(side => preview[side])} labels={sides.map(side => sideLabels[side])}/>;
  return <Modal isOpen className="staff-task-dialog gi-dialog" title={title}
    size={preview ? "lg" : "md"} onClose={() => !busy && close()} showCloseButton={!busy} closeOnEscape={!busy}
    closeOnOverlayClick={false} focusableBody={confirm} unsaved={!!reason || reviewed || choices !== initialChoices}
    footer={<div className="staff-task-actions">
      {preview ? <button type="button" className="btn btn-soft" disabled={busy}
        onClick={() => { if (confirm) { ask(false); showTop(); } else editIDs(); }}>Back</button> : <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
      {!preview ? <button type="button" className="btn btn-primary" disabled={busy || !valid} onClick={() => void load()}>{busy ? "Checking…" : "Load merge preview"}</button>
        : !eligible ? <ModalCloseButton disabled={busy}>Done</ModalCloseButton>
        : confirm ? <button type="button" className="btn btn-primary gi-commit" disabled={!ready || busy} onClick={() => void merge()}>Merge records</button>
        : <button type="button" className="btn btn-primary" disabled={busy || !ready}
          onClick={() => { ask(true); showTop(); }}>{busy ? "Working…" : "Review result"}</button>}
    </div>}>
    <div ref={body} className="gi-stack" tabIndex={-1}>
      {error && <p role="alert">{error}</p>}
      {!preview ? <>
        <div className="gi-ids">
          <label className="gi-input">Surviving guest ID
            <input autoComplete="off" maxLength={100} disabled={busy} value={ids.survivorId} onChange={e => changeIDs({ ...ids, survivorId: e.target.value })}/>
          </label>
          <button type="button" aria-label="Swap guest IDs" title="Swap guest IDs" className="gi-btn gi-square" disabled={busy}
            onClick={() => changeIDs({ sourceId: ids.survivorId, survivorId: ids.sourceId })}>
            <ArrowRightLeft size={16} aria-hidden/>
          </button>
          <label className="gi-input">Source guest ID
            <input autoComplete="off" maxLength={100} disabled={busy} value={ids.sourceId} onChange={e => changeIDs({ ...ids, sourceId: e.target.value })}/>
          </label>
        </div>
        {sourceId && sourceId === survivorId && <p role="alert">Choose two different profiles.</p>}
        <p className="gi-subtle">The source joins the surviving record. Preview checks login ownership, loyalty, previous merges and linked records.</p>
      </> : confirm ? <>
        {profiles}
        <h3>Resulting guest record</h3>
        <ModalRows rows={guestMergeFields.map(field => [fieldLabels[field], showValue(preview.fields[field][choices[field]])])}/>
        <ModalNote title="Your reason">{reason}</ModalNote>
        <ModalNote tone="warn" title="Historical links stay intact">Login accounts and loyalty balances do not move.</ModalNote>
      </> : <>
        {profiles}
        {!eligible && <div role="alert">
          <strong>This pair cannot be merged.</strong>
          {preview.blockingReasons.map(block => <p key={block}>{block}</p>)}
        </div>}
        <LinkedRecords data={preview}/>
        <div className="gi-flex"><h3>{eligible ? "Choose values to keep" : "Profile values"}</h3>
          <button type="button" className="gi-link" disabled={busy} onClick={() => void load()}><RefreshCw size={16} aria-hidden/>Refresh merge preview</button>
        </div>
        <div className="gi-picking">{guestMergeFields.map(field => <div className="gi-line" key={field} role="group" aria-label={fieldLabels[field]}>
          <span className="gi-caption">{fieldLabels[field]}</span>
          {sides.map(side => eligible ? <button type="button" key={side} aria-pressed={choices[field] === side}
            aria-label={sideLabels[side] + " · " + fieldLabels[field] + " · " + showValue(preview.fields[field][side])}
            disabled={busy} onClick={() => { tick(false); choose({ ...choices, [field]: side }); }}>
            <span>{showValue(preview.fields[field][side])}</span>{choices[field] === side && <Check size={16} aria-hidden/>}
          </button> : <span key={side}>{showValue(preview.fields[field][side])}</span>)}
        </div>)}</div>
        {eligible && <>
          <label className="gi-input">Merge reason and identity evidence
            <textarea required rows={3} disabled={busy} minLength={3} maxLength={1000} value={reason} onChange={e => { tick(false); write(e.target.value); }}/>
          </label>
          <label className="gi-check"><input type="checkbox" disabled={busy} checked={reviewed} onChange={e => tick(e.target.checked)}/>
            I verified the two records refer to the same person and reviewed each selected field.</label>
        </>}
      </>}
    </div>
  </Modal>;
}

export default function GuestDuplicatesPanel({ focusId = "" }: { focusId?: string }) {
  const { data: items, error, loading, refresh } = useHotelResource<DuplicateCandidate[]>("/api/staff/guests/duplicates");
  const [selected, select] = useState(focusId);
  const [dialog, open] = useState<"review" | "picker" | null>(focusId ? "review" : null);
  const [request, compare] = useState<MergeRequest | null>(null);
  const [notice, notify] = useState("");
  const result = useRef<HTMLParagraphElement>(null);
  const index = items?.findIndex(pair => pair.pairKey === selected) ?? -1;
  const position = Math.max(0, index);
  const pair = items?.[position];
  function close() {
    compare(null);
    open(null);
  }
  function saved(message: string) {
    close();
    notify(message);
    void refresh();
    requestAnimationFrame(() => result.current?.focus());
  }
  function pick(key: string) {
    select(key);
    open(null);
    notify("");
  }
  return <section className="gi-root" aria-label="Guest identity review">
    <header className="gi-flex gi-heading">
      <h2>Guest identity review</h2>
      <div className="gi-actions">
        <button type="button" className="gi-btn gi-square" aria-label="Refresh candidates" title="Refresh candidates"
          disabled={loading} onClick={() => { notify(""); void refresh(); }}><RefreshCw size={17} aria-hidden/></button>
        <button type="button" className="gi-btn" onClick={() => compare({ ids: { sourceId: "", survivorId: "" }, data: null })}>
          <Fingerprint size={18} aria-hidden/>Compare by ID
        </button>
      </div>
    </header>
    {notice && <p role="status" tabIndex={-1} ref={result} className="gi-notice">{notice}</p>}
    {loading ? <p role="status">Checking candidate records…</p> : error ? <p role="alert">{error}</p>
      : pair && items ? <section className="gi-desk">
        <div className="gi-bar gi-flex">
          <h3><ArrowLeftRight size={18} aria-hidden/>Compare profiles</h3>
          <div className="gi-stepper">
            <button type="button" className="gi-btn gi-square" aria-label="Previous pair" disabled={position === 0}
              onClick={() => pick(items[position - 1].pairKey)}><ChevronLeft size={17}/></button>
            <button type="button" className="gi-btn" aria-haspopup="dialog" aria-label="Choose pair" onClick={() => open("picker")}>
              Pair {position + 1} of {items.length}<ChevronDown size={16} aria-hidden/>
            </button>
            <button type="button" className="gi-btn gi-square" aria-label="Next pair" disabled={position + 1 === items.length}
              onClick={() => pick(items[position + 1].pairKey)}><ChevronRight size={17}/></button>
          </div>
        </div>
        {index < 0 && dialog === "review" && <p className="gi-notice" role="status">The requested pair is no longer in this queue.</p>}
        <Comparison key={pair.pairKey} pair={pair} review={() => { select(pair.pairKey); open("review"); }}
          merge={(ids, data) => compare({ ids, data })}/>
      </section>
      : <div className="gi-empty"><UsersRound size={29} aria-hidden/><p>No matching contact details. You can still compare two guest IDs.</p></div>}
    {!loading && !error && items && dialog === "picker" && <ChoosePair items={items} select={pick} close={close}/>}
    {!loading && !error && index >= 0 && pair && dialog === "review" && <ReviewDialog pair={pair} close={close} saved={saved}/>}
    {request && <MergeDialog request={request} close={close} saved={saved}/>}
  </section>;
}
