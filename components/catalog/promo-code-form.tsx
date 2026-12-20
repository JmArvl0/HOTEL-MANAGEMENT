"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { FormFieldError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage, validationIssueMessage } from "@/lib/errors";
import { isCalendarDate } from "@/lib/input-validation";
import { promoCodeProposal, promoSentence } from "@/lib/promo-codes";

type RoomType = { id: string; name: string };
const PREFIX = "promo";

/** Manager proposes a code. Owner or Admin approves it before guests can use it. */
export function PromoCodeForm({ roomTypes, today, onClose, onCreated }: {
  roomTypes: RoomType[]; today: string; onClose: () => void; onCreated: (code: string) => void;
}) {
  const [draft, setDraft] = useState({
    code: "", discountType: "percent", discountValue: "", bookFrom: today, bookTo: "", stayFrom: today, stayTo: "",
    minNights: "", minRoomAmount: "", maxUses: "", maxUsesPerGuest: "1", reason: "",
  });
  const [everyRoom, setEveryRoom] = useState(true);
  const [roomTypeIds, setRoomTypeIds] = useState<string[]>([]);
  const [fields, setFields] = useState<FormFieldErrors>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const clear = (field: string) => setFields(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)));
  const set = (field: keyof typeof draft, value: string) => { setDraft(current => ({ ...current, [field]: value })); clear(field); };
  const fail = (errors: FormFieldErrors) => {
    setFields(errors);
    requestAnimationFrame(() => document.getElementById(`${PREFIX}-${Object.keys(errors)[0]}`)?.focus());
  };
  const text = (field: keyof typeof draft, label: string, input: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div className="form-field-wrapper">
      <label htmlFor={`${PREFIX}-${field}`} className="form-label">{label}{input.required && <> <span className="required">*</span></>}</label>
      <input id={`${PREFIX}-${field}`} className="form-input" value={draft[field]} onChange={event => set(field, event.target.value)} {...input} {...formFieldProps(fields, field, PREFIX)} />
      <FormFieldError errors={fields} field={field} prefix={PREFIX} />
      {hint && <small className="muted">{hint}</small>}
    </div>
  );

  const percent = draft.discountType === "percent";
  const dates = [draft.bookFrom, draft.bookTo, draft.stayFrom, draft.stayTo];
  const whole = (value: string) => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const ready = Number(draft.discountValue) > 0 && dates.every(isCalendarDate) && (everyRoom || roomTypeIds.length > 0);
  const summary = ready ? promoSentence({
    discount_type: percent ? "percent" : "fixed", discount_value: draft.discountValue,
    book_from: draft.bookFrom, book_to: draft.bookTo, stay_from: draft.stayFrom, stay_to: draft.stayTo,
    room_type_ids: everyRoom ? null : roomTypeIds, min_nights: whole(draft.minNights),
    min_room_amount: Number(draft.minRoomAmount) > 0 ? draft.minRoomAmount : null,
    max_uses: whole(draft.maxUses), max_uses_per_guest: whole(draft.maxUsesPerGuest),
  }, roomTypes) : "Add a discount and dates to see what guests will get.";

  async function save() {
    if (saving) return;
    setError("");
    if (!everyRoom && !roomTypeIds.length) { setFields({ roomTypeIds: "Choose at least one room type." }); return; }
    const proposal = { ...draft, roomTypeIds: everyRoom ? [] : roomTypeIds };
    const parsed = promoCodeProposal.safeParse(proposal);
    if (!parsed.success) {
      const errors: FormFieldErrors = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= validationIssueMessage(issue);
      fail(errors);
      return;
    }
    setSaving(true);
    try {
      const response = await fetchPublic("/api/catalog/promo-codes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(proposal) });
      const body = await readResponse(response);
      if (response.ok) { onCreated(parsed.data.code); return; }
      const message = userMessage(body.error, "Unable to submit the promo code.");
      if (body.code === "PROMO_CODE_IN_USE") fail({ code: message }); else setError(message);
    } catch { setError("Unable to submit the promo code."); }
    finally { setSaving(false); }
  }

  return <Modal isOpen onClose={onClose} title="New promo code" description="The Owner approves the code before guests can use it." size="lg" headerVariant="branded"
    footer={<div className="form-actions">
      <button type="button" className="btn btn-soft" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-accent" onClick={save} disabled={saving}>{saving && <Loader2 className="spin" size={16} aria-hidden="true" />} {saving ? "Sending" : "Send for approval"}</button>
    </div>}>
    <div className="form-dialog promo-form">
      {error && <p className="booking-error" role="alert">{error}</p>}
      <div className="promo-form-grid promo-form-grid--offer">
        {text("code", "Code", { required: true, maxLength: 20, autoComplete: "off", spellCheck: false, placeholder: "SUMMER20", onChange: event => set("code", event.target.value.toUpperCase()) }, "3 to 20 letters, numbers or hyphens.")}
        <div className="form-field-wrapper">
          <label htmlFor="promo-discountType" className="form-label">Discount type</label>
          <HavenSelect id="promo-discountType" ariaLabel="Discount type" value={draft.discountType} onChange={value => set("discountType", value)}
            options={[{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed amount" }]} />
        </div>
        {text("discountValue", percent ? "Percent off" : "Amount off (₱)", { required: true, type: "number", inputMode: "decimal", min: 1, max: percent ? 99 : undefined, step: "0.01", placeholder: percent ? "20" : "500" }, "Room charge only.")}
      </div>
      <fieldset className="promo-form-group"><legend>Guests can book</legend>
        <div className="promo-form-grid">
          {text("bookFrom", "First day", { required: true, type: "date" })}
          {text("bookTo", "Last day", { required: true, type: "date", min: draft.bookFrom > today ? draft.bookFrom : today })}
        </div>
      </fieldset>
      <fieldset className="promo-form-group"><legend>For stays between</legend>
        <div className="promo-form-grid">
          {text("stayFrom", "First night", { required: true, type: "date" })}
          {text("stayTo", "Last night", { required: true, type: "date", min: draft.stayFrom > today ? draft.stayFrom : today })}
        </div>
      </fieldset>
      <fieldset className="promo-form-group"><legend>Room types</legend>
        <label className="checkbox-option"><input type="checkbox" checked={everyRoom} onChange={event => { setEveryRoom(event.target.checked); clear("roomTypeIds"); }} /><span>All room types</span></label>
        {!everyRoom && <div className="promo-form-rooms">{roomTypes.map(type => <label key={type.id} className="checkbox-option">
          <input type="checkbox" checked={roomTypeIds.includes(type.id)} onChange={event => {
            setRoomTypeIds(current => event.target.checked ? [...current, type.id] : current.filter(id => id !== type.id)); clear("roomTypeIds");
          }} /><span>{type.name}</span></label>)}</div>}
        <FormFieldError errors={fields} field="roomTypeIds" prefix={PREFIX} />
      </fieldset>
      <fieldset className="promo-form-group"><legend>Limits <small className="muted">Leave blank for none</small></legend>
        <div className="promo-form-grid">
          {text("minNights", "Minimum nights", { type: "number", inputMode: "numeric", min: 1 })}
          {text("minRoomAmount", "Minimum room charge (₱)", { type: "number", inputMode: "decimal", min: 1, step: "0.01" })}
          {text("maxUses", "Total uses", { type: "number", inputMode: "numeric", min: 1 })}
          {text("maxUsesPerGuest", "Uses per guest", { type: "number", inputMode: "numeric", min: 1 })}
        </div>
      </fieldset>
      {text("reason", "Reason", { required: true, maxLength: 500, placeholder: "Fill rooms in the rainy season" }, "The Owner sees this. Guests don't.")}
      <p className="promo-form-summary" aria-live="polite"><strong>{draft.code || "This code"}</strong> {summary}</p>
    </div>
  </Modal>;
}
