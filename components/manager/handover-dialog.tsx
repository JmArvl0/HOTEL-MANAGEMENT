"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCheck, CircleCheck, Search, Send, X } from "lucide-react";
import "./staff-task-dialog.css";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { HandoverArt } from "./handover-art";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { canAccess } from "@/lib/permissions";
import { canReceiveSource, departmentLabel, sourceLabel, type SourceOption, type SourceType } from "@/lib/operational-handover";
import type { OperationalStaff, ShiftHandover } from "@/lib/operations";
import type { Role } from "@/lib/types";

/** `label` is the reference people read, for a record whose id is internal. */
export type HandoverSource = { type: "cash_shift" | "reservation"; id: string; summary: string; label?: string };
type LinkedSource = Omit<HandoverSource, "type"> & { type: SourceType };
export type HandoverTask = { kind: "create"; source?: LinkedSource } | { kind: "resolve" | "acknowledge"; row: ShiftHandover };
export type SaveAction =
  | { action: "acknowledge" | "resolve"; id: string; version: number; note?: string }
  | { action: "handover"; id: string; sourceType: SourceType; sourceId: string; followUpId: string; summary: string };

type Choice = SourceOption & { detail: string };

function Lookup({ label, placeholder, choices, value, onChange, disabled, manual = false }: {
  label: string; placeholder: string; choices: Choice[]; value: string;
  onChange: (id: string) => void; disabled: boolean; manual?: boolean;
}) {
  const uid = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const selected = choices.find(row => row.id === value);
  function matches(text: string) {
    const term = text.trim().toLowerCase();
    return choices.filter(row => !term || [row.label, row.detail].some(field => field.toLowerCase().includes(term))).slice(0, 6);
  }
  const results = matches(query);
  const input = useRef<HTMLInputElement>(null);
  function choose(id: string) {
    onChange(id); setQuery(""); setIndex(-1); setOpen(false); input.current?.focus();
  }
  const visible = open && results.length > 0 && !disabled;
  return <div className="oh-lookup" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setIndex(-1); }
  }}>
    <label htmlFor={uid}>{label}</label>
    <div className="oh-input">
      {selected ? <Check size={16} aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
      <input ref={input} id={uid} role="combobox" aria-expanded={visible} aria-controls={uid + "-options"}
        aria-autocomplete="list" aria-activedescendant={visible && results[index] ? uid + "-" + index : undefined}
        autoComplete="off" placeholder={placeholder} disabled={disabled} maxLength={manual ? 80 : 100}
        value={query || selected?.label || value}
        onFocus={event => { event.target.select(); setOpen(true); }}
        onClick={() => setOpen(true)}
        onChange={event => {
          const next = event.target.value;
          setIndex(-1); setQuery(next); setOpen(true);
          const id = next.trim();
          // A search fragment is not a reference. Older records may still be entered by exact ID.
          // A label such as a confirmation number counts when it names one record only.
          const named = choices.filter(row => row.label.toLowerCase() === id.toLowerCase());
          const exact = choices.find(row => row.id === id) ?? (named.length === 1 ? named[0] : undefined);
          onChange(!manual ? "" : exact?.id ?? (matches(next).length ? "" : id));
        }}
        onKeyDown={event => {
          if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
          if (!results.length) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); setOpen(true);
            setIndex(current => event.key === "ArrowDown" ? (current + 1) % results.length : current <= 0 ? results.length - 1 : current - 1);
          } else if (event.key === "Enter" && visible) {
            event.preventDefault();
            if (results[index] || results.length === 1) choose((results[index] ?? results[0]).id);
          }
        }} />
      {(value || query) && !disabled && <button type="button" aria-label={"Clear " + label.toLowerCase()} onClick={() => { choose(""); setOpen(true); }}><X size={15} /></button>}
      <div id={uid + "-options"} role="listbox" aria-label={label} hidden={!visible}>
        {results.map((choice, i) => <div role="option" key={choice.id} id={uid + "-" + i}
          ref={node => { if (node && visible && i === index) node.scrollIntoView?.({ block: "nearest" }); }}
          aria-selected={i === index} onMouseDown={event => event.preventDefault()} onClick={() => choose(choice.id)}>
          <strong>{choice.label}</strong><small>{choice.detail}</small>
        </div>)}
      </div>
    </div>
    {(selected || !manual) && <small>{selected?.detail ?? (query && !results.length
      ? "No matching staff. Try another name." : "Select a staff member from the list.")}</small>}
  </div>;
}

function useSourceOptions(type: SourceType, role: Role, enabled: boolean) {
  const [options, setOptions] = useState<SourceOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const browse = !(type === "guest_request" && !canAccess(role, "guest_requests"))
    && !(type === "maintenance" && !canAccess(role, "maintenance_orders"));
  useEffect(() => {
    if (!browse || !enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic("/api/staff/handovers?source=" + type, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (!response.ok || !Array.isArray(body.data)) throw new Error();
        if (!controller.signal.aborted) setOptions(body.data);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }
    void load();
    return () => controller.abort();
  }, [type, browse, enabled]);
  return { options, failed, browse, reset() { setOptions(null); setFailed(false); } };
}

export function HandoverDialog({ task, staff, role, actorId, busy, onClose, onSave }: {
  task: HandoverTask; staff: OperationalStaff[]; role: Role; actorId: string; busy: boolean;
  onClose: () => void; onSave: (action: SaveAction) => Promise<void>;
}) {
  const formId = useId();
  const row = task.kind === "create" ? null : task.row;
  const source = task.kind === "create" ? task.source : undefined;
  const [type, setType] = useState<SourceType>(source?.type ?? (role === "maintenance" ? "maintenance" : "guest_request"));
  const [id, setId] = useState(source?.id ?? "");
  const [owner, setOwner] = useState("");
  const [note, setNote] = useState(source?.summary ?? "");
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLDivElement>(null);
  const request = useRef<{ signature: string; id: string } | null>(null);
  const types: SourceType[] = role === "housekeeping" ? ["guest_request", "housekeeping"] :
    role === "maintenance" ? ["maintenance", "guest_request"] : ["guest_request", "reservation", "housekeeping", "maintenance"];
  if (role === "front_desk") types.push("cash_shift");

  const { options, failed, browse, reset } = useSourceOptions(type, role, !source && !row);
  const selected = options?.find(item => item.id === id);
  const people = staff.filter(person => canReceiveSource(type, person.role, selected?.department)).map(person => ({
    id: person.id, label: person.name, detail: departmentLabel(person.role),
  }));
  const receiver = people.find(person => person.id === owner);
  const assignee = row && staff.find(person => person.id === row.follow_up_user_id);
  const ack = task.kind === "acknowledge";
  const max = row ? 500 : 1000;
  const ready = ack || (note.trim().length >= 3 && note.length <= max && Boolean(row || (id.trim() && receiver)));
  const dirty = note !== (source?.summary ?? "") || Boolean(owner || (!source && id));
  const title = ack ? "Acknowledge handover" : row ? "Record resolution" : review ? "Review handover" : "New handover";

  function step(next: boolean) {
    setReview(next);
    setError("");
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: "nearest" });
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !ready) return;
    setError("");
    if (!row && !review) { step(true); return; }
    try {
      if (row) await onSave(ack ? { action: "acknowledge", id: row.id, version: row.version } :
        { action: "resolve", id: row.id, version: row.version, note: note.trim() });
      else {
        const fields = { sourceType: type, sourceId: id.trim(), followUpId: owner, summary: note.trim() };
        const signature = JSON.stringify(fields);
        if (request.current?.signature !== signature) request.current = { signature, id: crypto.randomUUID() };
        await onSave({ action: "handover", ...fields, id: request.current.id });
      }
    } catch (cause) { setError(userMessage(cause, "Unable to save. Your entries are preserved.")); }
  }

  return <Modal isOpen title={title} className="oh-dialog staff-task-dialog" unsaved={dirty}
    onClose={onClose} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={false}
    footer={<div className="staff-task-actions">
      {review ? <button type="button" disabled={busy} className="btn btn-soft" onClick={() => step(false)}><ArrowLeft size={16} />Edit</button> :
        <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
      <button form={formId} type="submit" className="btn btn-primary" disabled={busy || !ready}>
        {busy ? "Saving…" : ack ? <><Check size={17} />Confirm receipt</> : row ? <><CircleCheck size={17} />Mark as resolved</> :
          review ? <><Send size={16} />Send handover</> : <>Review handover<ArrowRight size={16} /></>}
      </button>
    </div>}>
    <form id={formId} onSubmit={submit} className="oh-form staff-task-form">
      <div className="oh-step" tabIndex={-1} ref={heading} aria-label={title}>
        {row || source || review ? <div className="oh-summary">
          <div className="oh-preview">
            <HandoverArt source={row?.source_type ?? type} className="oh-thumb" />
            <div>
              <strong>{sourceLabel(row?.source_type ?? type)}</strong>
              <small>{row?.source_id ?? source?.label ?? selected?.label ?? id}</small>
              {selected && selected.label !== selected.id && <small>{selected.id}</small>}
            </div>
          </div>
          {row && <p>{row.summary}</p>}
          {review && <p>{note.trim()}</p>}
        </div> : <label>Source
          <select value={type} disabled={busy} onChange={event => {
            reset(); setType(event.target.value as SourceType); setId(""); setOwner(""); setError("");
          }}>
            {types.map(key => <option key={key} value={key}>{sourceLabel(key)}</option>)}
          </select>
        </label>}
      </div>
      {review && receiver && <div className="oh-recipient">
        <span>From you</span><ArrowRight size={18} /><div><strong>{receiver.label}</strong><small>{receiver.detail}</small></div>
      </div>}
      {ack && <p className="oh-info"><CheckCheck size={18} />{row?.follow_up_user_id === actorId
        ? "This confirms receipt. The follow-up stays open."
        : "You’re confirming receipt as Manager. " + (assignee ? assignee.name + " stays assigned." : "The assignment stays the same.")}</p>}
      {!row && !review && <>
        {!source && <div>
          <Lookup key={type} label="Which record?" manual value={id} disabled={busy}
            onChange={next => {
              setId(next);
              if (options?.find(item => item.id === next)?.department !== selected?.department) setOwner("");
            }}
            choices={(options ?? []).map(item => ({ ...item, detail: item.id }))}
            placeholder={browse ? type === "reservation" ? "Find a booking or type its HVN number" : "Find a record or paste its ID" : "Enter the exact record ID"} />
          {!selected && <small>{id ? "The exact reference will be verified when you save." : failed ? "Suggestions unavailable. You can still enter the exact ID." :
            !browse || options?.length === 0 ? "Paste the ID from the original record." :
            !options ? "Loading recent references…" : "Choose a suggestion or enter the exact record ID."}</small>}
        </div>}
        <Lookup key={"staff-" + type + (selected?.department ?? "")} label="Who should do it?" choices={people} value={owner} disabled={busy || !people.length}
          placeholder="Search by name or department" onChange={setOwner} />
        {!people.length && <p role="alert">No eligible staff available for this record.</p>}
      </>}
      {!ack && !review && <div>
        <label>{row ? "Resolution note" : "What needs attention?"}
          <textarea required minLength={3} maxLength={max} rows={3} value={note} disabled={busy}
            aria-describedby={formId + "-help"} onChange={e => setNote(e.target.value)}
            placeholder={row ? "Describe the outcome" : "What happened and what should happen next?"} />
        </label>
        <small id={formId + "-help"}>{note.length > 0 && note.trim().length < 3
          ? "Enter at least 3 characters." : note.length >= max - 75 ? (max - note.length) + " characters left" : "Leave out private guest and payment details."}</small>
      </div>}
      {error && <p role="alert">{error}</p>}
    </form>
  </Modal>;
}
