"use client";

import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import type { z } from "zod";
import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { Modal } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage, validationIssueMessage } from "@/lib/errors";

type RoomType = { id: string; name: string };

/** State, validation and sending for a proposal that the Owner approves. */
export function useApprovalForm<Draft extends Record<string, string>, Output>({ prefix, endpoint, initial, schema, toProposal = draft => draft, failure, conflicts = {}, onCreated }: {
  prefix: string; endpoint: string; initial: Draft; schema: z.ZodType<Output>; failure: string;
  /** Turns the typed text into the request body. Room types are added here. */
  toProposal?: (draft: Draft) => Record<string, unknown>;
  /** Server error codes that belong to one field. */
  conflicts?: Record<string, string>;
  onCreated: (proposal: Output) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [everyRoom, setEveryRoom] = useState(true);
  const [roomTypeIds, setRoomTypeIds] = useState<string[]>([]);
  const [fields, setFields] = useState<FormFieldErrors>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const clear = (field: string) => setFields(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)));
  const set = (field: keyof Draft & string, value: string) => { setDraft(current => ({ ...current, [field]: value })); clear(field); };
  const fail = (errors: FormFieldErrors) => {
    setFields(errors);
    requestAnimationFrame(() => {
      const field = document.getElementById(`${prefix}-${Object.keys(errors)[0]}`);
      field?.closest("details")?.setAttribute("open", "");
      field?.focus();
    });
  };

  async function save() {
    if (saving) return;
    setError("");
    if (!everyRoom && !roomTypeIds.length) { setFields({ roomTypeIds: "Choose at least one room type." }); return; }
    const proposal = { ...toProposal(draft), roomTypeIds: everyRoom ? [] : roomTypeIds };
    const parsed = schema.safeParse(proposal);
    if (!parsed.success) {
      const errors: FormFieldErrors = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= validationIssueMessage(issue);
      fail(errors);
      return;
    }
    setSaving(true);
    try {
      const response = await fetchPublic(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(proposal) });
      const body = await readResponse(response);
      if (response.ok) { onCreated(parsed.data); return; }
      const message = userMessage(body.error, failure), field = conflicts[String(body.code)];
      if (field) fail({ [field]: message }); else setError(message);
    } catch { setError(failure); }
    finally { setSaving(false); }
  }

  return {
    draft, set, error, saving, save,
    /** Null means every room type. */
    roomTypeIds: everyRoom ? null : roomTypeIds,
    roomsChosen: everyRoom || roomTypeIds.length > 0,
    fieldError: (field: string) => <FormFieldError errors={fields} field={field} prefix={prefix} />,
    text: (field: keyof Draft & string, label: string, input: InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
      <div className="form-field-wrapper">
        <label htmlFor={`${prefix}-${field}`} className="form-label">{label}{input.required && <> <span className="required">*</span></>}</label>
        <input id={`${prefix}-${field}`} className="form-input" value={draft[field]} onChange={event => set(field, event.target.value)} {...input} {...formFieldProps(fields, field, prefix)} />
        <FormFieldError errors={fields} field={field} prefix={prefix} />
        {hint && <small className="muted">{hint}</small>}
      </div>
    ),
    rooms: (roomTypes: RoomType[]) => (
      <fieldset className="approval-form-group"><legend>Room types</legend>
        <label className="checkbox-option"><input type="checkbox" checked={everyRoom} onChange={event => { setEveryRoom(event.target.checked); clear("roomTypeIds"); }} /><span>All room types</span></label>
        {!everyRoom && <div className="approval-form-rooms">{roomTypes.map(type => <label key={type.id} className="checkbox-option">
          <input type="checkbox" checked={roomTypeIds.includes(type.id)} onChange={event => {
            setRoomTypeIds(current => event.target.checked ? [...current, type.id] : current.filter(id => id !== type.id)); clear("roomTypeIds");
          }} /><span>{type.name}</span></label>)}</div>}
        <FormFieldError errors={fields} field="roomTypeIds" prefix={prefix} />
      </fieldset>
    ),
  };
}

export function ApprovalDialog({ form, title, description, summary, aside, action = "Send for approval", brief, onClose, children }: {
  form: { error: string; saving: boolean; save: () => void }; title: string; description: string;
  /** The live plain-language sentence at the end of the form. */
  summary: ReactNode;
  /** Shows the result beside the form. The sentence is then read aloud only. */
  aside?: ReactNode; action?: string;
  /** The result in a few words, kept beside the actions on a phone. */
  brief?: ReactNode; onClose: () => void; children: ReactNode;
}) {
  return <Modal isOpen onClose={onClose} title={title} description={description} size="lg" aside={aside}
    footer={<div className="form-actions approval-form-actions">
      {brief && <p className="approval-form-brief" aria-hidden="true">{brief}</p>}
      <button type="button" className="btn btn-soft" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-accent" onClick={form.save} disabled={form.saving}>{form.saving && <Loader2 className="spin" size={16} aria-hidden="true" />} {form.saving ? "Sending" : action}</button>
    </div>}>
    <div className="form-dialog approval-form">
      {form.error && <p className="booking-error" role="alert">{form.error}</p>}
      {children}
      <p className={`approval-form-summary${aside ? " sr-only" : ""}`} aria-live="polite">{summary}</p>
    </div>
  </Modal>;
}
