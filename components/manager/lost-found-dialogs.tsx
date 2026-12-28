import { useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, ShieldCheck, UserRound } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ERROR_COPY, userMessage } from "@/lib/errors";
import { manilaInputToIso, type FoundEvent, type FoundItem } from "@/lib/operations";
import type { Role } from "@/lib/types";
import { FoundArt, foundCategory, foundChoices } from "./found-art";
import { actionLabels, ClaimNote, ItemTag, stamp, type ItemAction } from "./lost-found-item";
import styles from "./staff-booking-dialog.module.css";

export const sheet = styles.dialog + " " + styles.editor + " desk-sheet lf-sheet";
export const endpoint = "/api/staff/lost-found";
const eventLabels: Record<string, string> = {
  found: "Reported by Housekeeping", secure: "Item secured", claim: "Claim recorded", authorize_release: "Release authorized",
  reject_claim: "Claim declined", release: "Item released", dispose: "Disposition recorded", take_custody: "Custody acknowledged",
};

export function HistoryDialog({ item, events, role, close }: {
  item: FoundItem; events: FoundEvent[]; role: Role; close: () => void;
}) {
  const history = events.filter(event => event.item_id === item.id &&
    (role !== "housekeeping" || ["found", "secure", "take_custody"].includes(event.action)))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return <Modal isOpen className={sheet} title="Custody history" onClose={close}
    footer={<ModalCloseButton />}>
    <div className={styles.form}>
      <ItemTag item={item} />
      {history.length ? <ol className="lf-history" aria-label="Chain of custody">
        {history.map(event => <li key={event.id}>
          <span aria-hidden><Check size={14} /></span>
          <div><strong>{eventLabels[event.action] ?? event.action.replaceAll("_", " ")}</strong>
            <small>{event.actor_name || "Staff member"} · <time dateTime={event.created_at}>{stamp(event.created_at)}</time></small>
            <p>{event.note}</p>
          </div>
        </li>)}
      </ol> : <p>No custody events to show.</p>}
    </div>
  </Modal>;
}

const prompts: Record<ItemAction, { label: string; example: string; effect: string; confirm?: string; submit?: string }> = {
  secure: { label: "Storage location", example: "Front desk safe · Tray B", effect: "Once secured, Front Desk can record a claim." },
  claim: { label: "Claim note", example: "How did the claimant identify the item?", effect: "A Manager reviews the claim before release.", submit: "Save claim" },
  authorize_release: { label: "Verification note", example: "What matches the report?", effect: "Front Desk must verify identity before handing over the item." },
  reject_claim: { label: "Reason for declining", example: "Which details did not match?", effect: "The item stays secured. Front Desk can file a new claim." },
  release: {
    label: "Handover note", example: "How did you verify the claimant?", effect: "This closes the report and records the handover.",
    confirm: "I verified the claimant's identity and am handing over the item.", submit: "Confirm release",
  },
  dispose: {
    label: "Disposition reason", example: "Which policy applies and how was the item handled?", effect: "This closes the report. No further claims can be filed.",
    confirm: "I checked the hotel's retention policy and have authority to dispose of this item.", submit: "Confirm disposition",
  },
  take_custody: {
    label: "Handover note", example: "Who handed the item to you?", submit: "Confirm custody",
    effect: "Confirm you have the item in hand. Storage stays the same.",
  },
};

const privacy = "Leave out ID numbers, payment and contact details.";
const localTime = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);
type Task = { action: "record"; item?: never } | { action: ItemAction; item: FoundItem };

export function ItemForm({ task, role, close, saved, refresh }: {
  task: Task; role: Role; close: () => void; saved: (id: string, message: string) => void; refresh: () => void;
}) {
  const { action, item } = task;
  const formId = useId();
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [initialTime] = useState(localTime);
  const [when, setWhen] = useState(initialTime);
  const [note, setNote] = useState("");
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const prompt = action === "record" ? null : prompts[action];
  const title = action === "record" ? "Report found item" : actionLabels[action];
  const submitLabel = action === "record" ? "Save item" : prompt?.submit ?? title;
  const dirty = Boolean(description || location || when !== initialTime || note || verified);

  // Keep a manual category in the ordinary, editable description so it survives a reload.
  const prefix = Object.values(foundChoices).find(label => description.startsWith(label + " · "));
  function changeCategory(label: string) {
    const text = prefix ? description.slice(prefix.length + 3) : description;
    const next = label ? label + " · " + text : text;
    if (next.length > 500) return fail("Shorten the description to include the item type.");
    setDescription(next);
  }
  function fail(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || stale) return;
    let payload;
    if (action === "record") {
      if ((prefix ? description.slice(prefix.length + 3) : description).trim().length < 3) return fail("Describe the item in at least 3 characters.");
      if (location.trim().length < 2) return fail("Enter the room or area where the item was found.");
      let foundAt;
      try { foundAt = manilaInputToIso(when); } catch { return fail("Enter a valid date and time."); }
      if (Date.parse(foundAt) > Date.now()) return fail("Choose a time in the past.");
      payload = { action, id, description: description.trim(), location: location.trim(), foundAt };
    } else {
      if (note.trim().length < 3) return fail("Enter at least 3 characters.");
      if (prompt?.confirm && !verified) return fail("Confirm before continuing.");
      payload = { action, id, version: item.version, note: note.trim(), ...(prompt?.confirm && { identityVerified: true }) };
    }
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await fetchPublic(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        if (response.status === 409 || response.status === 403) setStale(true);
        throw new Error(body.message ?? body.error);
      }
      saved(id, action === "record" ? "Item saved. Secure it when it is in storage." : eventLabels[action] + ".");
    } catch (caught) {
      fail(userMessage(caught, ERROR_COPY.unknown));
      pending.current = false;
      setSaving(false);
    }
  }

  return <Modal isOpen className={sheet} title={title} onClose={close} unsaved={dirty}
    closeOnEscape={!saving} closeOnOverlayClick={!saving} showCloseButton={!saving}
    footer={<div className={styles.footer}>
      <ModalCloseButton disabled={saving}>Cancel</ModalCloseButton>
      {stale ? <button className="lf-button" type="button" onClick={refresh}>Refresh items</button>
        : <button className="lf-button" type="submit" form={formId} disabled={saving}
          data-tone={action === "dispose" || action === "reject_claim" ? "danger" : "primary"}>
          {saving ? "Saving…" : submitLabel}
        </button>}
    </div>}>
    <form noValidate id={formId} className={styles.form} onSubmit={submit} onChange={() => { if (!stale) setError(""); }}>
      <fieldset className={styles.editFields} disabled={saving || stale}>
        {item && prompt ? <>
          <ItemTag item={item} />
          {["authorize_release", "reject_claim", "release"].includes(action) && <ClaimNote item={item} role={role} />}
          {action === "take_custody" && <div className="lf-transfer"><UserRound size={16} aria-hidden />{item.custodian_name || "Staff member"}<ArrowRight size={16} aria-hidden /><strong>You</strong></div>}
          <label className={styles.field}>{prompt.label}
            {action === "secure"
              ? <input type="text" required minLength={3} maxLength={500} placeholder={prompt.example} value={note} onChange={e => setNote(e.target.value)} />
              : <textarea rows={3} required minLength={3} maxLength={500} placeholder={prompt.example} value={note} onChange={e => setNote(e.target.value)} />}
          </label>
          {["claim", "authorize_release", "reject_claim", "release"].includes(action) && <small className="lf-hint">{privacy}</small>}
          <p className="lf-help"><ShieldCheck size={18} aria-hidden />{prompt.effect}</p>
          {prompt.confirm && <label className="lf-confirm"><input type="checkbox" checked={verified} required onChange={e => setVerified(e.target.checked)} />{prompt.confirm}</label>}
        </> : <>
          <label className={styles.field}>Item description
            <textarea rows={2} required minLength={3} maxLength={500} placeholder="Tan wallet with brass snap" aria-describedby={formId + "-safe"}
              value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          <small className="lf-hint" id={formId + "-safe"}>{privacy}</small>
          <div className="lf-item-tag">
            <FoundArt description={description} />
            <label className={styles.field}>Item illustration
              <select value={prefix ?? ""} onChange={e => changeCategory(e.target.value)}>
                <option value="">Auto · {foundChoices[foundCategory(description)]}</option>
                {Object.values(foundChoices).map(label => <option key={label}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className={styles.field}>Found at
            <input type="text" required minLength={2} maxLength={120} placeholder="Room or area" value={location} onChange={e => setLocation(e.target.value)} />
          </label>
          <label className={styles.field}>Found time (Manila)
            <input type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} />
          </label>
        </>}
      </fieldset>
      {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
    </form>
  </Modal>;
}
