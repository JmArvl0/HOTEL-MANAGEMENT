"use client";

import { ApprovalDialog, useApprovalForm } from "@/components/catalog/approval-form";
import type { ApprovalFormProps } from "@/components/catalog/approval-panel";
import { DAY_LABELS, EVERY_DAY } from "@/lib/days-of-week";
import { isCalendarDate } from "@/lib/input-validation";
import { MAX_MIN_NIGHTS, stayRuleName, stayRuleProposal, stayRuleSentence, type StayRuleKind } from "@/lib/stay-rules";

const KINDS: [StayRuleKind, string, string][] = [
  ["min_stay", "Minimum stay", "Guests who arrive on these dates stay a set number of nights."],
  ["closed_to_arrival", "No check-in", "Nobody checks in on these dates. Guests can still stay through them."],
];

/** Manager proposes a rule. Owner or Admin approves it before it applies to online bookings. */
export function StayRuleForm({ roomTypes, today, onClose, onCreated }: ApprovalFormProps) {
  const form = useApprovalForm({
    prefix: "stay-rule", endpoint: "/api/catalog/stay-rules", schema: stayRuleProposal, failure: "Unable to submit the stay rule.",
    initial: { kind: "min_stay", startDate: today, endDate: "", daysOfWeek: String(EVERY_DAY), minNights: "2", reason: "" },
    toProposal: draft => ({ ...draft, daysOfWeek: Number(draft.daysOfWeek), minNights: draft.kind === "min_stay" ? draft.minNights : null }),
    onCreated: rule => onCreated(stayRuleName({ kind: rule.kind, min_nights: rule.minNights, start_date: rule.startDate, end_date: rule.endDate })),
  });
  const { draft, set, text } = form;
  const minimum = draft.kind === "min_stay", days = Number(draft.daysOfWeek), nights = Number(draft.minNights);
  const ready = form.roomsChosen && days > 0 && isCalendarDate(draft.startDate) && isCalendarDate(draft.endDate) && draft.endDate >= draft.startDate
    && (!minimum || Number.isInteger(nights) && nights >= 2 && nights <= MAX_MIN_NIGHTS);

  const sentence = ready ? stayRuleSentence({
    kind: minimum ? "min_stay" : "closed_to_arrival", start_date: draft.startDate, end_date: draft.endDate, days_of_week: days,
    room_type_ids: form.roomTypeIds, min_nights: minimum ? nights : null,
  }, roomTypes) : "Add dates to see what the rule does.";

  return <ApprovalDialog form={form} title="New stay rule" description="The Owner approves the rule before it applies to online bookings." onClose={onClose}
    summary={sentence} brief={minimum ? `At least ${nights || "–"} nights` : "No check-in"} aside={<>
      <h3>{minimum ? "Nights to book, at least" : "Check-in"}</h3>
      <p className="modal-aside-value">{minimum ? nights || "–" : "Closed"}</p>
      <p>{sentence}</p>
    </>}>
    <fieldset className="approval-form-group"><legend>Rule</legend>
      <div className="approval-choices">{KINDS.map(([kind, label, help]) => <label key={kind} className="approval-choice">
        <input type="radio" name="stay-rule-kind" checked={draft.kind === kind} onChange={() => set("kind", kind)} /><strong>{label}</strong><small>{help}</small>
      </label>)}</div>
    </fieldset>
    <div className="approval-form-grid">
      {text("startDate", "First arrival date", { required: true, type: "date" })}
      {text("endDate", "Last arrival date", { required: true, type: "date", min: draft.startDate > today ? draft.startDate : today })}
      {minimum && text("minNights", "Minimum nights", { required: true, type: "number", inputMode: "numeric", min: 2, max: MAX_MIN_NIGHTS })}
    </div>
    <fieldset className="approval-form-group"><legend>Arrival days <small className="muted">The rule covers only these weekdays</small></legend>
      <div className="approval-days">{DAY_LABELS.map((label, bit) => <button key={label} id={bit ? undefined : "stay-rule-daysOfWeek"} type="button" aria-pressed={(days & 1 << bit) !== 0}
        onClick={() => set("daysOfWeek", String(days ^ 1 << bit))}>{label}</button>)}</div>
      {form.fieldError("daysOfWeek")}
    </fieldset>
    {form.rooms(roomTypes)}
    {text("reason", "Reason", { required: true, maxLength: 500, placeholder: "Christmas and New Year demand" }, "The Owner sees this. Guests don't.")}
  </ApprovalDialog>;
}
