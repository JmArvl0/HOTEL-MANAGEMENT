"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Check, Search, X } from "lucide-react";
import "./staff-task-dialog.css";
import { Modal } from "@/components/ui/Modal";
import { ModalChips, ModalNote, SideTicket } from "@/components/ui/modal-parts";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { canAccess } from "@/lib/permissions";
import { canReceiveSource, departmentLabel, sourceLabel, type SourceOption, type SourceType } from "@/lib/operational-handover";
import type { OperationalStaff, ShiftHandover } from "@/lib/operations";
import type { Role } from "@/lib/types";

/** `label` is the reference people read, for a record whose id is internal. */
export type HandoverSource = { type: "cash_shift" | "reservation"; id: string; summary: string; label?: string };
export type HandoverTask = { kind: "create"; source?: HandoverSource } | { kind: "resolve"; row: ShiftHandover };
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

function SourceField({ type, role, value, onChange, busy }: {
  type: SourceType; role: Role; value: string; onChange: (id: string, department?: string) => void; busy: boolean;
}) {
  const [options, setOptions] = useState<SourceOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const browse = !(type === "guest_request" && !canAccess(role, "guest_requests"))
    && !(type === "maintenance" && !canAccess(role, "maintenance_orders"));
  useEffect(() => {
    if (!browse) return;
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
  }, [type, browse]);
  return <div>
    <Lookup label="Which record?" manual value={value} disabled={busy} onChange={id => onChange(id, options?.find(item => item.id === id)?.department)}
      choices={(options ?? []).map(row => ({ ...row, detail: row.id }))}
      placeholder={browse ? type === "reservation" ? "Find a booking or type its HVN number" : "Find a recent record or paste its ID" : "Enter the exact record ID"} />
    {!options?.some(item => item.id === value) && <small>{value ? "The exact reference will be verified when you save." : failed ? "Suggestions unavailable. You can still enter the exact ID." :
      !browse || options?.length === 0 ? "Paste the ID from the original record." :
      !options ? "Loading recent references…" : "Choose a suggestion or enter the exact record ID."}</small>}
  </div>;
}

export function HandoverDialog({ task, staff, role, busy, onClose, onSave }: {
  task: HandoverTask; staff: OperationalStaff[]; role: Role; busy: boolean;
  onClose: () => void; onSave: (action: SaveAction) => Promise<void>;
}) {
  const formId = useId();
  const row = task.kind === "resolve" ? task.row : null;
  const source = task.kind === "create" ? task.source : undefined;
  const [type, setType] = useState<SourceType>(source?.type ?? "guest_request");
  const [id, setId] = useState(source?.id ?? "");
  const [department, setDepartment] = useState<string>();
  const [owner, setOwner] = useState("");
  const [note, setNote] = useState(source?.summary ?? "");
  const [error, setError] = useState("");
  const request = useRef<{ signature: string; id: string } | null>(null);
  const types: SourceType[] = role === "housekeeping" ? ["guest_request", "housekeeping"] :
    role === "maintenance" ? ["guest_request", "maintenance"] : ["guest_request", "reservation", "housekeeping", "maintenance"];
  if (role === "front_desk") types.push("cash_shift");
  const people = staff.filter(person => canReceiveSource(type, person.role, department)).map(person => ({
    id: person.id, label: person.name, detail: departmentLabel(person.role),
  }));
  const receiver = people.find(person => person.id === owner);
  const max = row ? 500 : 1000;
  const ready = note.trim().length >= 3 && (row || (id.trim() && receiver));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !ready) return;
    setError("");
    try {
      if (row) await onSave({ action: "resolve", id: row.id, version: row.version, note: note.trim() });
      else {
        const fields = { sourceType: type, sourceId: id.trim(), followUpId: owner, summary: note.trim() };
        const signature = JSON.stringify(fields);
        if (request.current?.signature !== signature) request.current = { signature, id: crypto.randomUUID() };
        await onSave({ action: "handover", ...fields, id: request.current.id });
      }
    } catch (cause) { setError(userMessage(cause, "Unable to save. Your entries are preserved.")); }
  }
  return <Modal isOpen title={row ? "How was it resolved?" : "Leave a note"} className="oh-dialog staff-task-dialog"
    description={row ? sourceLabel(row.source_type) + " · " + row.source_id : "For the next shift"}
    aside={<>
      <h3>{row ? "What stays on record" : "What the next shift will see"}</h3>
      <SideTicket to={row ? "Resolved" : receiver?.label ?? "Nobody chosen yet"} level={sourceLabel(row?.source_type ?? type)} tone="ok" text={note.trim()} empty={row ? "How it was resolved" : "Your note shows here"} from={row?.source_id ?? source?.label ?? (id.trim() || "No record yet")} />
    </>}
    onClose={onClose} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={false}
    footer={<div className="staff-task-actions">
      <button type="button" disabled={busy} className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button form={formId} type="submit" className="btn btn-primary" disabled={busy || !ready}>
        {busy ? "Saving…" : row ? "Mark as resolved" : receiver ? `Leave it for ${receiver.label}` : "Leave the note"}
      </button>
    </div>}>
    <form id={formId} onSubmit={submit} className="oh-form staff-task-form">
      {row && <ModalNote title="The note">{row.summary}</ModalNote>}
      <div className="modal-memo">
        <textarea aria-label={row ? "Resolution note" : "What needs attention?"} required minLength={3} maxLength={max} rows={4} value={note} disabled={busy}
          aria-describedby={formId + "-help"} onChange={e => setNote(e.target.value)}
          placeholder={row ? "What was done, and how did it end?" : "What needs attention, and what is the next step?"} />
        <p id={formId + "-help"}><span>{note.length > 0 && note.trim().length < 3
          ? "Enter at least 3 characters." : "Leave out sensitive guest and payment details."}</span><span>{note.length}/{max}</span></p>
      </div>
      {!row && <>
        {source ? <ModalNote title={`About this ${sourceLabel(source.type).toLowerCase()}`}>{source.label ?? source.id}</ModalNote> : <>
          <ModalChips label="What is it about?" value={type} disabled={busy} options={types.map(key => ({ value: key, label: sourceLabel(key) }))} onChange={next => {
            if (next === type) return;
            setType(next as SourceType); setId(""); setDepartment(undefined); setOwner(""); setError("");
          }} />
          <SourceField key={type} type={type} role={role} value={id} busy={busy} onChange={(next, dept) => {
            setId(next); setDepartment(dept);
            if (dept !== department) setOwner("");
          }} />
        </>}
        <Lookup key={"staff-" + type + (department ?? "")} label="Who should do it?" choices={people} value={owner} disabled={busy}
          placeholder="Search by name or department" onChange={setOwner} />
        {!people.length && <p role="alert">No eligible staff available for this record.</p>}
      </>}
      {error && <p role="alert">{error}</p>}
    </form>
  </Modal>;
}
