import type { AskPromptOptions } from "@/components/ui/action-dialogs";

export const REPAIR_NOTE_MAX = 1000;

/** Asks Maintenance what was repaired before a guest request is completed. Null means cancelled. */
export async function askRepairNote(dialogs: { askPrompt: (options: AskPromptOptions) => Promise<string | null> }, request: string) {
  const note = await dialogs.askPrompt({
    title: "Is the repair done?", submitText: "Mark as done",
    message: `${request ? `"${request}". ` : ""}Your note closes the linked work order and stays in its history.`,
    label: "What did you repair?",
    placeholder: "For example: Replaced the shower mixer cartridge; tested hot and cold water.",
    multiline: true, rows: 3, required: true,
    validation: value => {
      const text = String(value ?? "").trim();
      return !text ? "Describe the repair you did." : text.length > REPAIR_NOTE_MAX ? `Keep it under ${REPAIR_NOTE_MAX.toLocaleString("en-PH")} characters.` : null;
    },
  });
  return note === null ? null : note.trim();
}
