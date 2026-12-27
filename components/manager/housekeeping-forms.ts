import type { AskFormData, AskFormOptions } from "@/components/ui/action-dialogs";
import type { FormField } from "@/components/ui/FormDialog";
import { roomChecklist } from "@/lib/room-checklist";
import type { RecordItem } from "@/lib/types";
import type { CleaningDraft } from "./housekeeping-queue-panel";

const taskNames: Record<string, string> = {
  checkout_cleaning: "Checkout clean",
  stayover_cleaning: "Stayover clean",
  maintenance_cleanup: "Repair cleanup",
  guest_request: "Guest request",
  inspection: "Inspection",
  reclean: "Reclean",
};

function heading(item: RecordItem, title: string, note?: string) {
  const room = item.room_number ?? item.number;
  const task = taskNames[String(item.task_type)] ?? "Room care";
  const context = [room && `Room ${room}`, task].filter(Boolean).join(" · ");
  return {
    title,
    className: "hk-task-form",
    description: note ? `${context}\n${note}` : context,
  };
}

function note(label: string, max = 500, min = 3): FormField {
  return {
    key: "reason", type: "textarea", rows: 3, label, required: true,
    validation: value => {
      const length = String(value ?? "").trim().length;
      if (length < min) return min === 1 ? "Add a reason." : "Enter at least 3 characters.";
      return length > max ? `Use ${max} characters or fewer.` : null;
    },
  };
}

function priority(defaultValue: string, helpText?: string): FormField {
  return {
    key: "priority", label: "Priority", type: "radio", required: true, defaultValue, helpText,
    options: [{ value: "normal", label: "Normal" }, { value: "high", label: "High" }, { value: "urgent", label: "Urgent" }],
    validation: value => value ? null : "Choose a priority.",
  };
}

export function acceptTaskForm(item: RecordItem, action: "start" | "assign", name?: string): AskFormOptions {
  const start = action === "start";
  const submitText = start ? item.task_type === "guest_request" ? "Start request" : "Start cleaning"
    : name ? `Assign to ${name}` : "Claim task";
  const message = start ? !item.assigned_user_id ? "You’ll take this task and start work now." : undefined
    : name ? `${name} will receive this task.` : "This adds the task to your list without starting it.";
  return { ...heading(item, start ? "Start work?" : name ? "Assign this task?" : "Take this task?", message), fields: [], submitText };
}

export function completeTaskForm(item: RecordItem, choice?: CleaningDraft): AskFormOptions {
  const delivery = item.task_type === "guest_request";
  const checks: FormField[] = roomChecklist.map(({ key, label }) => ({
    key, label, type: "checkbox", defaultValue: typeof choice === "object" && Boolean(choice[key]),
    validation: value => value === true ? null : "Finish this item first.",
  }));
  const damage: FormField = {
    key: "damage", label: "Did you find any damage?", type: "radio",
    options: [{ value: "no", label: "No damage" }, { value: "yes", label: "Yes" }],
    validation: value => value ? null : "Choose yes or no.",
    helpText: "Unreported damage needs a repair report before the room can be released.",
  };
  return {
    ...heading(item, delivery ? "Complete guest request" : "Finish cleaning",
      delivery ? "Confirm the guest received the requested service."
        : item.maintenance_blocked ? "Maintenance still holds this room." : undefined),
    fields: [
      ...(delivery ? [] : [...checks, damage]),
      { key: "notes", label: "Completion note (optional)", type: "textarea", rows: 2,
        validation: value => String(value ?? "").trim().length > 1000 ? "Use 1,000 characters or fewer." : null },
    ],
    submitText: delivery ? "Complete request" : "Confirm cleaning",
  };
}

export function completionPayload(item: RecordItem, data: AskFormData) {
  return {
    checklist: item.task_type === "guest_request" ? {} : {
      ...Object.fromEntries(roomChecklist.map(({ key }) => [key, Boolean(data[key])])),
      damage_found: data.damage === "yes",
    },
    notes: String(data.notes ?? ""),
  };
}

export function inspectRoomForm(item: RecordItem, choice?: "passed" | "failed"): AskFormOptions {
  const blocked = item.maintenance_blocked === true;
  return {
    ...heading(item, "Review inspection", blocked ? "Maintenance must clear this room before it can pass." : undefined),
    fields: [
      { key: "result", label: "Inspection result", type: "radio", required: true,
        defaultValue: blocked && choice === "passed" ? "" : choice ?? "",
        options: [{ value: "passed", label: "Pass", disabled: blocked }, { value: "failed", label: "Reclean" }],
        helpText: blocked ? "A reclean opens a new task." : "Pass releases the room. Reclean opens a new task for Housekeeping.",
        validation: value => value === "failed" || (value === "passed" && !blocked) ? null : "Choose an inspection result." },
      { ...note("What needs cleaning?", 1000, 1), dependsOn: "result", showWhen: value => value === "failed" },
    ],
    submitText: values => values.result === "failed" ? "Send for reclean" : values.result === "passed" ? "Pass inspection" : "Save inspection",
  };
}

export function problemReportForm(item: RecordItem, finishing = false): AskFormOptions {
  return {
    ...heading(item, finishing ? "Report damage" : "Report an issue",
      finishing ? "After Maintenance receives this report, your cleaning checks will be submitted again." : undefined),
    fields: [
      { key: "category", label: "Type of problem", type: "text", required: true, defaultValue: "General",
        validation: value => {
          const length = String(value ?? "").trim().length;
          return length >= 2 && length <= 100 ? null : "Use 2 to 100 characters.";
        } },
      { ...note("What needs repair?", 1000), key: "description", placeholder: "Describe the issue and where to find it" },
      priority("normal", "High and urgent reports block room release until Maintenance clears the issue."),
    ],
    submitText: finishing ? "Report and finish" : "Send to Maintenance",
  };
}

export function priorityForm(item: RecordItem): AskFormOptions {
  return {
    ...heading(item, "Set priority"),
    fields: [priority("high"), note("Reason for the change")], submitText: "Save priority",
  };
}

const serviceOptions = {
  late_service: ["Mark service late", "This raises priority and makes the task due now.", "Reason for the delay", "Mark late"],
  service_declined: ["Guest declined service", "This defers service and leaves the room status unchanged.", "Guest’s response", "Record decline"],
  defer: ["Defer service", "The task stays open for follow-up.", "Reason for deferral", "Defer service"],
  dnd: ["Do Not Disturb", "Daily cleaning pauses until Front Desk clears the hold or the guest checks out.", "What did the guest ask for?", "Set Do Not Disturb"],
  sendBack: ["Return to Housekeeping", "This removes the room from the ready list and opens a high-priority reclean.", "What needs cleaning?", "Send for cleaning"],
};

export function serviceForm(item: RecordItem, action: keyof typeof serviceOptions): AskFormOptions {
  const [title, message, question, submitText] = serviceOptions[action];
  return { ...heading(item, title, message), fields: [note(question, 500, action === "sendBack" ? 1 : 3)], submitText };
}

export function handoverForm(item: RecordItem, own: boolean, team: { id: string; name: string }[], unavailable: boolean): AskFormOptions {
  const verb = own ? "Hand over" : "Reassign";
  const message = [
    item.status === "in_progress" && "Work will restart. The next attendant must repeat every check.",
    unavailable && "Staff list unavailable. You can still leave this task open for the team.",
  ].filter(Boolean).join(" ");
  return {
    ...heading(item, `${verb} task`, message),
    fields: [
      { key: "to", label: "Next attendant", type: "select", required: true, defaultValue: "anyone",
        options: [{ value: "anyone", label: "Anyone on the team" }, ...team.map(person => ({ value: person.id, label: person.name }))] },
      note(own ? "Why, and what’s left to do?" : "Why change the assignment?"),
    ],
    submitText: verb,
  };
}
