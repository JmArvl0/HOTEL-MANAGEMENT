"use client";
import { FormFieldError, formFieldProps, focusFirstFormError, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { FormEvent, useId, useRef, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import { Bed, CalendarPlus, CircleCheckBig, Clock, ConciergeBell, DoorOpen, Droplets, Layers, Send, Sparkles, Wrench, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RequestQuantity } from "./request-quantity";
import type { RequestOption } from "@/lib/request-options";

// Catalog keys stay manager-controlled. Unknown services use a neutral bell.
const serviceIcons: Record<string, LucideIcon> = {
  extra_towels: Layers, extra_pillows: Bed, toiletries: Droplets,
  housekeeping: Sparkles, maintenance: Wrench, room_change: DoorOpen,
  stay_extension: CalendarPlus, late_check_out: Clock,
};

const maxDescriptionLength = 500;
const countedItems = new Set(["extra_towels", "extra_pillows"]);

export function GuestRequestForm({ reservations, options }: { reservations: { id: string; confirmation_number: string | null; room_type: string }[]; options: RequestOption[] }) {
  const router = useRouter();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const quantityNote = options
    .filter(({ value }) => selected.includes(value) && countedItems.has(value))
    .map(({ label, value }) => label + " × " + (counts[value] ?? 1))
    .join(", ");
  const noteLimit = maxDescriptionLength - (quantityNote ? quantityNote.length + 1 : 0);
  const [submitted, setSubmitted] = useState(0);
  const [formKey, setFormKey] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<FormFieldErrors>({});
  const submitting = useRef(false);
  const retry = useRef<{ signature: string; key: string } | null>(null);

  function toggle(value: string) {
    if (countedItems.has(value)) setCounts(prev => ({ ...prev, [value]: 1 }));
    setSelected((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting.current) return; submitting.current = true; setLoading(true); setError("");
    const formElement = event.currentTarget;
    setFields({});
    const form = new FormData(formElement);
    const requestedCheckOut = String(form.get("requestedCheckOut") ?? "");
    const payload = {
      reservationId: String(form.get("reservationId")),
      requestTypes: form.getAll("requestType").map(String),
      description: [quantityNote, String(form.get("description") ?? "").trim()].filter(Boolean).join("\n") || undefined,
      ...(selected.includes("stay_extension") ? { requestedCheckOut } : {}),
    };
    if ((payload.description?.length ?? 0) > maxDescriptionLength) {
      const errors = { description: "Shorten the note to " + noteLimit + " characters to include quantities." };
      setFields(errors);
      focusFirstFormError(formElement, errors);
      submitting.current = false; setLoading(false); return;
    }
    const signature = JSON.stringify(payload);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    try {
    const response = await fetchPublic("/api/account/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, idempotencyKey: retry.current.key }) });
    const body = await readResponse(response); setLoading(false);
    if (!response.ok) { setFields(body.fields ?? {}); focusFirstFormError(formElement, body.fields ?? {}); setError(Object.keys(body.fields ?? {}).length ? "Please check the highlighted details." : userMessage(body.error, "Unable to submit your request.")); return; }
    retry.current = null;
    setSubmitted((count) => count + 1);
    setSelected([]); setFormKey((key) => key + 1);
    router.refresh();
    } catch { setError("We couldn't confirm your request. Check My requests before sending it again."); }
    finally { submitting.current = false; setLoading(false); }
  }

  function close() { setError(""); setFields({}); setOpen(false); setSubmitted(0); }

  if (!reservations.length) return <p className="customer-empty-note">A confirmed or current reservation is required before submitting a guest request.</p>;
  return <>
    <section className="cgr-request-invitation">
      <span className="cgr-invitation-icon"><ConciergeBell size={22} aria-hidden="true" /></span>
      <div>
        <h2>Need something for your stay?</h2>
        <p>Choose as many items as you need — they&rsquo;re sent together, and Front Desk reviews each submission before it&rsquo;s granted.</p>
      </div>
      <button type="button" className="btn btn-accent" onClick={() => { setSelected([]); setSubmitted(0); setOpen(true); }}><ConciergeBell size={15} aria-hidden="true" />Make a request</button>
    </section>
    <Modal isOpen={open} onClose={close} title={submitted ? "Request submitted" : "Make a request"} description={submitted ? "Front Desk has been notified." : "Select services for your stay. Front Desk will review them together."} size="xl" headerVariant="branded" className="customer-guest-request-dialog guest-task-panel" footer={<div className="cgr-modal-actions">{submitted ? <><button type="button" className="btn btn-soft" onClick={() => setSubmitted(0)}>Submit another request</button><button type="button" className="btn btn-accent" onClick={close}>Done</button></> : <><button type="button" className="btn btn-soft" onClick={close}>Cancel</button><button type="submit" form={formId} className="btn btn-accent" disabled={loading || selected.length === 0}><Send size={15} />{loading ? "Submitting…" : "Submit request"}</button></>}</div>}>
      {submitted ? <div className="cgr-submit-success">
        <CircleCheckBig size={34} aria-hidden="true" />
        <h3>Submitted — Front Desk will review</h3>
        <p>{submitted > 1 ? `${submitted} submissions sent. ` : ""}Watch the badge on each request below turn from <b>Pending review</b> to <b>Approved</b> or <b>Declined</b>.</p>
      </div> : <form id={formId} className="customer-request-form wide cgr-form" key={formKey} onSubmit={submit}>
        <label>Reservation<select name="reservationId" required>{reservations.map((reservation) => <option value={reservation.id} key={reservation.id}>{reservation.confirmation_number ?? reservation.id} · {reservation.room_type}</option>)}</select></label>
        <fieldset className="customer-request-options"><legend>What can we help with? <small className="customer-data-note">Choose one or more services.</small></legend><FormFieldError errors={fields} field="requestTypes" prefix="request" />
          <div className="request-options-list">{options.map((option) => {
            const Icon = Object.hasOwn(serviceIcons, option.value) ? serviceIcons[option.value] : ConciergeBell;
            return (
              <div key={option.value} className="service-choice">
                <label className="request-option">
                  <Icon size={18} aria-hidden="true" />
                  <span>{option.label}</span>
                  <input type="checkbox" name="requestType" value={option.value} checked={selected.includes(option.value)} onChange={() => toggle(option.value)} />
                </label>
                {selected.includes(option.value) && countedItems.has(option.value) &&
                  <RequestQuantity label={option.label} value={counts[option.value] ?? 1}
                    onChange={value => setCounts(prev => ({ ...prev, [option.value]: value }))} />}
              </div>
            );
          })}</div>
        </fieldset>
        {selected.includes("stay_extension") && <label>Requested new check-out<input name="requestedCheckOut" type="date" required {...formFieldProps(fields, "requestedCheckOut", "request")} /><FormFieldError errors={fields} field="requestedCheckOut" prefix="request" /></label>}
        <label>Details <small className="customer-data-note">Optional — one note applies to everything you chose above.</small><textarea name="description" rows={4} maxLength={noteLimit} placeholder="Add delivery instructions or a preferred time." {...formFieldProps(fields, "description", "request")} /><FormFieldError errors={fields} field="description" prefix="request" /></label>
        {error && <HavenErrorAlert title="Request needs attention" body={error} variant="customer" />}
      </form>}
    </Modal>
  </>;
}
