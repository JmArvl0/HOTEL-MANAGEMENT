"use client";

import { ApprovalDialog, useApprovalForm } from "@/components/catalog/approval-form";
import type { ApprovalFormProps } from "@/components/catalog/approval-panel";
import { DAY_LABELS, EVERY_DAY, daysFallInRange } from "@/lib/days-of-week";
import { isCalendarDate } from "@/lib/input-validation";
import { MAX_MIN_NIGHTS, stayRuleName, stayRuleProposal, stayRuleSentence } from "@/lib/stay-rules";

export function StayRuleForm({ roomTypes, today, initialDate, onClose, onCreated }: ApprovalFormProps) {
  const form = useApprovalForm({
    prefix: "stay-rule", endpoint: "/api/catalog/stay-rules", schema: stayRuleProposal, failure: "Unable to submit the stay rule.",
    initial: { kind: "min_stay", startDate: initialDate && initialDate > today ? initialDate : today, endDate: "", daysOfWeek: String(EVERY_DAY), minNights: "2", reason: "" },
    toProposal: draft => ({ ...draft, daysOfWeek: Number(draft.daysOfWeek), minNights: draft.kind === "min_stay" ? draft.minNights : null }),
    onCreated: rule => onCreated(stayRuleName({ kind: rule.kind, min_nights: rule.minNights, start_date: rule.startDate, end_date: rule.endDate })),
  });
  const { draft, set, text } = form;
  const minimum = draft.kind === "min_stay", days = Number(draft.daysOfWeek), nights = Number(draft.minNights);
  const ready = form.roomsChosen && days > 0 && isCalendarDate(draft.startDate) && isCalendarDate(draft.endDate) && draft.endDate >= draft.startDate
    && daysFallInRange(draft.startDate, draft.endDate, days) && (!minimum || Number.isInteger(nights) && nights >= 2 && nights <= MAX_MIN_NIGHTS);

  const sentence = ready ? stayRuleSentence({
    kind: minimum ? "min_stay" : "closed_to_arrival", start_date: draft.startDate, end_date: draft.endDate, days_of_week: days,
    room_type_ids: form.roomTypeIds, min_nights: minimum ? nights : null,
  }, roomTypes) : "Choose arrival dates and days to preview this rule.";

  return <ApprovalDialog form={form} subject="stay rule" onClose={onClose} summary={sentence} review={<div className="approval-offer">{sentence}</div>}>
    <fieldset className="approval-form-group">
      <legend>Rule</legend>
      <div className="approval-choices">{[["min_stay", "Minimum stay"], ["closed_to_arrival", "No check-in"]].map(([kind, label]) => <label key={kind}>
        <input type="radio" name="stay-rule-kind" checked={draft.kind === kind} onChange={() => set("kind", kind)} />{label}
      </label>)}</div>
    </fieldset>
    {minimum ? text("minNights", "Minimum nights", { required: true, type: "number", inputMode: "numeric", min: 2, max: MAX_MIN_NIGHTS })
      : <small>Guests may stay through these dates or check out.</small>}
    <div className="approval-form-grid">
      {text("startDate", "First arrival date", { required: true, type: "date" })}
      {text("endDate", "Last arrival date", { required: true, type: "date", min: draft.startDate > today ? draft.startDate : today })}
    </div>
    <fieldset className="approval-form-group"><legend>Arrival days</legend>
      <div className="approval-days">{DAY_LABELS.map((label, bit) => <button key={label} id={bit ? undefined : "stay-rule-daysOfWeek"} type="button" aria-pressed={(days & 1 << bit) !== 0}
        onClick={() => set("daysOfWeek", String(days ^ 1 << bit))}>{label}</button>)}</div>
      {form.fieldError("daysOfWeek")}
    </fieldset>
    {form.rooms(roomTypes)}
    {text("reason", "Reason for approval", { required: true, maxLength: 500, placeholder: "Why this change?" })}
  </ApprovalDialog>;
}
