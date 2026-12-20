"use client";

import { ApprovalDialog, useApprovalForm } from "@/components/catalog/approval-form";
import type { ApprovalFormProps } from "@/components/catalog/approval-panel";
import { HavenSelect } from "@/components/ui/haven-select";
import { isCalendarDate } from "@/lib/input-validation";
import { promoCodeProposal, promoSentence } from "@/lib/promo-codes";

/** Manager proposes a code. Owner or Admin approves it before guests can use it. */
export function PromoCodeForm({ roomTypes, today, onClose, onCreated }: ApprovalFormProps) {
  const form = useApprovalForm({
    prefix: "promo", endpoint: "/api/catalog/promo-codes", schema: promoCodeProposal,
    failure: "Unable to submit the promo code.", conflicts: { PROMO_CODE_IN_USE: "code" },
    initial: {
      code: "", discountType: "percent", discountValue: "", bookFrom: today, bookTo: "", stayFrom: today, stayTo: "",
      minNights: "", minRoomAmount: "", maxUses: "", maxUsesPerGuest: "1", reason: "",
    },
    onCreated: proposal => onCreated(proposal.code),
  });
  const { draft, set, text } = form;
  const percent = draft.discountType === "percent";
  const whole = (value: string) => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const ready = form.roomsChosen && Number(draft.discountValue) > 0 && [draft.bookFrom, draft.bookTo, draft.stayFrom, draft.stayTo].every(isCalendarDate);
  const summary = ready ? promoSentence({
    discount_type: percent ? "percent" : "fixed", discount_value: draft.discountValue,
    book_from: draft.bookFrom, book_to: draft.bookTo, stay_from: draft.stayFrom, stay_to: draft.stayTo,
    room_type_ids: form.roomTypeIds, min_nights: whole(draft.minNights),
    min_room_amount: Number(draft.minRoomAmount) > 0 ? draft.minRoomAmount : null,
    max_uses: whole(draft.maxUses), max_uses_per_guest: whole(draft.maxUsesPerGuest),
  }, roomTypes) : "Add a discount and dates to see what guests will get.";

  return <ApprovalDialog form={form} title="New promo code" description="The Owner approves the code before guests can use it."
    summary={<><strong>{draft.code || "This code"}</strong> {summary}</>} onClose={onClose}>
    <div className="approval-form-grid approval-form-grid--offer">
      {text("code", "Code", { required: true, maxLength: 20, autoComplete: "off", spellCheck: false, placeholder: "SUMMER20", onChange: event => set("code", event.target.value.toUpperCase()) }, "3 to 20 letters, numbers or hyphens.")}
      <div className="form-field-wrapper">
        <label htmlFor="promo-discountType" className="form-label">Discount type</label>
        <HavenSelect id="promo-discountType" ariaLabel="Discount type" value={draft.discountType} onChange={value => set("discountType", value)}
          options={[{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed amount" }]} />
      </div>
      {text("discountValue", percent ? "Percent off" : "Amount off (₱)", { required: true, type: "number", inputMode: "decimal", min: 1, max: percent ? 99 : undefined, step: "0.01", placeholder: percent ? "20" : "500" }, "Room charge only.")}
    </div>
    <fieldset className="approval-form-group"><legend>Guests can book</legend>
      <div className="approval-form-grid">
        {text("bookFrom", "First day", { required: true, type: "date" })}
        {text("bookTo", "Last day", { required: true, type: "date", min: draft.bookFrom > today ? draft.bookFrom : today })}
      </div>
    </fieldset>
    <fieldset className="approval-form-group"><legend>For stays between</legend>
      <div className="approval-form-grid">
        {text("stayFrom", "First night", { required: true, type: "date" })}
        {text("stayTo", "Last night", { required: true, type: "date", min: draft.stayFrom > today ? draft.stayFrom : today })}
      </div>
    </fieldset>
    {form.rooms(roomTypes)}
    <fieldset className="approval-form-group"><legend>Limits <small className="muted">Leave blank for none</small></legend>
      <div className="approval-form-grid">
        {text("minNights", "Minimum nights", { type: "number", inputMode: "numeric", min: 1 })}
        {text("minRoomAmount", "Minimum room charge (₱)", { type: "number", inputMode: "decimal", min: 1, step: "0.01" })}
        {text("maxUses", "Total uses", { type: "number", inputMode: "numeric", min: 1 })}
        {text("maxUsesPerGuest", "Uses per guest", { type: "number", inputMode: "numeric", min: 1 })}
      </div>
    </fieldset>
    {text("reason", "Reason", { required: true, maxLength: 500, placeholder: "Fill rooms in the rainy season" }, "The Owner sees this. Guests don't.")}
  </ApprovalDialog>;
}
