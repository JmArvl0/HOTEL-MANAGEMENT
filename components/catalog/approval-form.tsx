"use client";

import { useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, Loader2 } from "lucide-react";
import type { z } from "zod";
import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage, validationIssueMessage } from "@/lib/errors";
import "./approval-form.css";

type RoomType = { id: string; name: string; active?: boolean };

/** The server receives the validated draft only after a separate review step. */
export function useApprovalForm<Draft extends Record<string, string>, Output>({ prefix, endpoint, initial, schema, toProposal = draft => draft, failure, conflicts = {}, onCreated }: {
  prefix: string; endpoint: string; initial: Draft; schema: z.ZodType<Output>; failure: string;
  toProposal?: (draft: Draft) => Record<string, unknown>;
  conflicts?: Record<string, string>;
  onCreated: (proposal: Output) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [everyRoom, setEveryRoom] = useState(true);
  const [roomTypeIds, setRoomTypeIds] = useState<string[]>([]);
  const [fields, setFields] = useState<FormFieldErrors>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState(false);
  const modified = !everyRoom || Object.keys(initial).some(key => initial[key] !== draft[key]);
  const clear = (field: string) => setFields(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)));
  const set = (field: keyof Draft & string, value: string) => { setDraft(current => ({ ...current, [field]: value })); clear(field); };
  const fail = (errors: FormFieldErrors) => {
    setReview(false);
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
    if (!everyRoom && !roomTypeIds.length) return fail({ roomTypeIds: "Choose at least one room type." });
    const proposal = { ...toProposal(draft), roomTypeIds: everyRoom ? [] : roomTypeIds };
    const parsed = schema.safeParse(proposal);
    if (!parsed.success) {
      const errors: FormFieldErrors = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= validationIssueMessage(issue);
      fail(errors);
      return;
    }
    if (!review) { setReview(true); return; }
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
    draft, set, error, saving, save, review, modified,
    edit: () => { setError(""); setReview(false); },
    roomTypeIds: everyRoom ? null : roomTypeIds,
    roomsChosen: everyRoom || roomTypeIds.length > 0,
    fieldError: (field: string) => <FormFieldError errors={fields} field={field} prefix={prefix} />,
    text: (field: keyof Draft & string, label: string, input: InputHTMLAttributes<HTMLInputElement>) => (
      <div className="form-field-wrapper">
        <label htmlFor={`${prefix}-${field}`} className="form-label">{label}{input.required && <> <span className="required" aria-hidden="true">*</span></>}</label>
        <input id={`${prefix}-${field}`} className="form-input" value={draft[field]} onChange={event => set(field, event.target.value)} {...input} {...formFieldProps(fields, field, prefix)} />
        <FormFieldError errors={fields} field={field} prefix={prefix} />
      </div>
    ),
    rooms: (roomTypes: RoomType[]) => (
      <div className="form-field-wrapper">
        <label htmlFor={`${prefix}-roomTypeIds`} className="form-label">Rooms</label>
        <select className="form-input" id={`${prefix}-roomTypeIds`} value={everyRoom ? "all" : "selected"}
          {...formFieldProps(fields, "roomTypeIds", prefix)} onChange={event => { setEveryRoom(event.target.value === "all"); clear("roomTypeIds"); }}>
          <option value="all">All room types</option>
          <option value="selected" disabled={!roomTypes.some(type => type.active !== false)}>Selected room types</option>
        </select>
        {!everyRoom && <div className="approval-form-rooms">{roomTypes.filter(type => type.active !== false).map(type => <label key={type.id} className="checkbox-option">
          <input type="checkbox" checked={roomTypeIds.includes(type.id)} onChange={event => {
            const checked = event.target.checked;
            setRoomTypeIds(current => checked ? [...current, type.id] : current.filter(id => id !== type.id)); clear("roomTypeIds");
          }} /><span>{type.name}</span></label>)}</div>}
        <FormFieldError errors={fields} field="roomTypeIds" prefix={prefix} />
      </div>
    ),
  };
}

export function ApprovalDialog({ form, subject, summary, preview, review, onClose, children }: {
  form: { error: string; saving: boolean; save: () => void; review: boolean; modified: boolean; edit: () => void; draft: { reason: string } };
  subject: string; summary: ReactNode; preview?: ReactNode; review: ReactNode;
  onClose: () => void; children: ReactNode;
}) {
  const id = useId();
  const body = useRef<HTMLFormElement>(null);
  function moveFocus() {
    requestAnimationFrame(() => {
      const target = body.current?.querySelector<HTMLElement>("[data-review], input:not([disabled]), select");
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: "nearest" });
    });
  }
  return <Modal isOpen onClose={onClose} title={`${form.review ? "Review" : "New"} ${subject}`} className="approval-create-modal"
    size="md" unsaved={form.modified} showCloseButton={!form.saving} closeOnEscape={!form.saving} closeOnOverlayClick={!form.saving}
    footer={<div className="form-actions approval-form-actions">
      {form.review ? <button type="button" className="btn btn-soft" disabled={form.saving} onClick={() => { form.edit(); moveFocus(); }}><ArrowLeft size={16} aria-hidden="true" /> Edit</button>
        : <ModalCloseButton>Cancel</ModalCloseButton>}
      <button type="submit" form={id} className="btn btn-accent" disabled={form.saving}>
        {form.saving ? <><Loader2 className="spin" size={16} aria-hidden="true" /> Sending</> : form.review ? "Send for approval" : <>Review <ChevronRight size={16} aria-hidden="true" /></>}
      </button>
    </div>}>
    <form ref={body} id={id} className="approval-form" noValidate onSubmit={event => {
      event.preventDefault();
      void form.save();
      if (!form.review) requestAnimationFrame(() => body.current?.querySelector<HTMLElement>("[data-review]")?.focus());
    }}>
      {form.review ? <>
        <section tabIndex={-1} data-review aria-label="Proposal">{review}</section>
        <div className="approval-reason"><strong>Reason</strong><p>{form.draft.reason.trim()}</p></div>
        <small>Applies to new online bookings after Owner or Admin approval.</small>
      </> : <>
        {children}
        {preview}
        <p className={`approval-form-summary${preview ? " sr-only" : ""}`} aria-live="polite">{summary}</p>
      </>}
      {form.error && <p className="booking-error" role="alert">{form.error}</p>}
    </form>
  </Modal>;
}
