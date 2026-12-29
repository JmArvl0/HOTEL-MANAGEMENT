"use client";

import { ApprovalDialog, useApprovalForm } from "@/components/catalog/approval-form";
import type { ApprovalFormProps } from "@/components/catalog/approval-panel";
import { ModalRows } from "@/components/ui/modal-parts";
import { HavenSelect } from "@/components/ui/haven-select";
import { isCalendarDate } from "@/lib/input-validation";
import { formatPeso } from "@/lib/format";
import { promoCodeProposal, promoOffer, promoRooms, promoRows, promoSentence, type PromoTerms } from "@/lib/promo-codes";
import { exampleDiscount } from "./stay-estimate";

export function PromoCodeForm({ roomTypes, today, initialDate, initialField, onClose, onCreated }: ApprovalFormProps) {
  const start = initialDate && initialDate > today ? initialDate : today;
  const form = useApprovalForm({
    prefix: "promo", endpoint: "/api/catalog/promo-codes", schema: promoCodeProposal,
    failure: "Unable to submit the promo code.", conflicts: { PROMO_CODE_IN_USE: "code" },
    initial: {
      code: "", discountType: "percent", discountValue: "", bookFrom: initialField === "stay" ? today : start, bookTo: "", stayFrom: start, stayTo: "",
      minNights: "", minRoomAmount: "", maxUses: "", maxUsesPerGuest: "1", reason: "",
    },
    onCreated: proposal => onCreated(proposal.code),
  });
  const { draft, set, text } = form;
  const percent = draft.discountType === "percent";
  const whole = (value: string) => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const value = Number(draft.discountValue) || 0;
  const validOffer = percent ? value >= 1 && value <= 99 : value >= .01 && value <= 10_000_000;
  const ready = form.roomsChosen && validOffer && [draft.bookFrom, draft.bookTo, draft.stayFrom, draft.stayTo].every(isCalendarDate)
    && draft.bookFrom <= draft.bookTo && draft.stayFrom <= draft.stayTo;
  const terms: PromoTerms = {
    discount_type: percent ? "percent" : "fixed", discount_value: draft.discountValue,
    book_from: draft.bookFrom, book_to: draft.bookTo, stay_from: draft.stayFrom, stay_to: draft.stayTo,
    room_type_ids: form.roomTypeIds, min_nights: whole(draft.minNights),
    min_room_amount: Number(draft.minRoomAmount) > 0 ? draft.minRoomAmount : null,
    max_uses: whole(draft.maxUses), max_uses_per_guest: whole(draft.maxUsesPerGuest),
  };
  const summary = ready ? promoSentence(terms, roomTypes) : "Add a discount and dates to preview this offer.";
  const offer = promoOffer(terms.discount_type, value);
  const sample = Math.max(10000, Number(terms.min_room_amount) || 0, percent ? 0 : 2 * value);
  const after = Math.round((sample - exampleDiscount(terms, sample)) * 100) / 100;
  const preview = validOffer && <section className="approval-offer" aria-label="What guests will get">
    <strong>{draft.code ? draft.code + " · " : ""}{offer} the room charge</strong>
    <span>Example · {formatPeso(sample)} becomes {formatPeso(after)}</span>
  </section>;

  return <ApprovalDialog form={form} subject="promo code" summary={<><strong>{draft.code || "This code"}</strong> {summary}</>}
    preview={preview} onClose={onClose} review={<>{preview}<ModalRows rows={[...promoRows(terms), ["Rooms", promoRooms(terms, roomTypes)]]} /></>}>
    {text("code", "Code", { required: true, maxLength: 20, autoComplete: "off", spellCheck: false, placeholder: "SUMMER20", onChange: event => set("code", event.target.value.toUpperCase()) })}
    <div className="approval-form-grid">
      <div className="form-field-wrapper">
        <label htmlFor="promo-discountType" className="form-label">Discount</label>
        <HavenSelect id="promo-discountType" ariaLabel="Discount type" value={draft.discountType} onChange={value => set("discountType", value)}
          options={[{ value: "percent", label: "Percentage" }, { value: "fixed", label: "Fixed amount" }]} />
      </div>
      {text("discountValue", percent ? "Percent off" : "Amount off (₱)", { required: true, type: "number", inputMode: "decimal", min: percent ? 1 : .01, max: percent ? 99 : 10000000, step: "0.01", placeholder: percent ? "20" : "500" })}
      {text("bookFrom", "Book from", { required: true, type: "date" })}
      {text("bookTo", "Book until", { required: true, type: "date", min: draft.bookFrom > today ? draft.bookFrom : today })}
      {text("stayFrom", "First night", { required: true, type: "date" })}
      {text("stayTo", "Last night", { required: true, type: "date", min: draft.stayFrom > today ? draft.stayFrom : today })}
    </div>
    {form.rooms(roomTypes)}
    <details className="approval-limits"><summary>Limits · optional</summary>
      <div className="approval-form-grid">
        {text("minNights", "Minimum nights", { type: "number", inputMode: "numeric", min: 1, max: 365 })}
        {text("minRoomAmount", "Minimum room charge (₱)", { type: "number", inputMode: "decimal", min: .01, step: "0.01", max: 10000000 })}
        {text("maxUses", "Total uses", { type: "number", inputMode: "numeric", min: 1, max: 1000000 })}
        {text("maxUsesPerGuest", "Uses per account", { type: "number", inputMode: "numeric", min: 1, max: 1000 })}
      </div>
    </details>
    {text("reason", "Reason for approval", { required: true, maxLength: 500, placeholder: "Why this change?" })}
  </ApprovalDialog>;
}
