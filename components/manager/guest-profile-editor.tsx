"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Pencil } from "lucide-react";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { MobileNumberField } from "@/components/ui/mobile-number-field";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { normalizePhone } from "@/lib/input-validation";
import type { RecordItem } from "@/lib/types";
import styles from "./staff-booking-dialog.module.css";
import { SideTicket } from "@/components/ui/modal-parts";

function profileFields(guest: RecordItem) {
  return {
    phone: typeof guest.phone === "string" ? guest.phone : null,
    address: typeof guest.address === "string" ? guest.address : null,
    preferences: typeof guest.preferences === "string" ? guest.preferences : null,
  };
}

export default function GuestProfileEditor({ guest, onSaved }: { guest: RecordItem; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  return <>
    <button type="button" className="guest-edit" title="Edit guest profile" aria-label="Edit guest profile"
      onClick={() => { setEditing(true); setSaved(false); }}><Pencil size={17} aria-hidden="true" /></button>
    {saved && <p role="status" className="guest-saved"><CheckCircle2 size={15} aria-hidden="true" /> Guest profile saved.</p>}
    {editing && <EditDialog guest={guest} onClose={() => setEditing(false)}
      onRefresh={success => { setEditing(false); setSaved(success); onSaved(); }} />}
  </>;
}

function EditDialog({ guest, onClose, onRefresh }: {
  guest: RecordItem;
  onClose: () => void;
  onRefresh: (saved: boolean) => void;
}) {
  const id = useId();
  const [expected] = useState(() => profileFields(guest));
  const [initialPhone] = useState(() => normalizePhone(expected.phone ?? "") ?? expected.phone ?? "");
  const [address, setAddress] = useState(expected.address ?? "");
  const [preferences, setPreferences] = useState(expected.preferences ?? "");
  const [phoneChanged, setPhoneChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [confirm, setConfirm] = useState<"discard" | "reload" | null>(null);
  const pending = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const dirty = phoneChanged || address !== (expected.address ?? "") || preferences !== (expected.preferences ?? "");

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function requestClose() {
    if (pending.current) return;
    if (confirm) setConfirm(null);
    else if (dirty) setConfirm("discard");
    else onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || stale || confirm || !dirty) return;
    const form = event.currentTarget;
    const tel = form.querySelector<HTMLInputElement>("input[type=tel]");
    if (phoneChanged && tel && !tel.checkValidity()) {
      tel.focus();
      return;
    }
    // Untouched legacy numbers must round-trip verbatim, even if today's
    // parser would reject or reformat them. Empty is a deliberate removal.
    const phone = phoneChanged ? String(new FormData(form).get("phone") ?? "") : expected.phone ?? "";
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await fetchPublic(`/api/staff/guests/${encodeURIComponent(String(guest.id))}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expected, phone, address, preferences }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setError(body.error ?? "The guest profile could not be saved.");
        setStale(body.code === "GUEST_PROFILE_CHANGED");
        return;
      }
      onRefresh(true);
    } catch {
      setError("We couldn’t confirm the save. Check your connection and try again.");
    } finally {
      pending.current = false;
      setSaving(false);
      requestAnimationFrame(() => alert.current?.focus());
    }
  }

  return <DeskSheet confirmDiscard={false} title="Edit guest profile" description={`${guest.name || "Unnamed guest"} · ${guest.id}`}
    className={`${styles.dialog} ${styles.editor}`} busy={saving} onClose={requestClose}
    aside={<><h3>The guest record after this</h3>
      <SideTicket to={String(guest.name || "Unnamed guest")} text={preferences} empty="No preferences" from={address.trim() || "No address"} />
      <p>Used for every stay of this guest.</p></>}
    footer={<div className={styles.footer}>
      {confirm && <span role="alert" className={styles.discardPrompt}>
        {confirm === "reload" ? "Discard edits and reload the latest profile?" : "Discard unsaved changes?"}
      </span>}
      <div className={styles.footerActions}>
        {confirm ? <>
          <button type="button" autoFocus className={styles.back} onClick={() => setConfirm(null)}>Keep editing</button>
          <button type="button" className={styles.discard} onClick={() => confirm === "reload" ? onRefresh(false) : onClose()}>
            {confirm === "reload" ? "Discard & reload" : "Discard edits"}
          </button>
        </> : <>
          <button type="button" className={styles.back} disabled={saving} onClick={requestClose}>Cancel</button>
          {stale ? <button type="button" className="btn desk-primary" onClick={() => setConfirm("reload")}>Reload profile</button>
            : <button type="submit" form={id} className="btn desk-primary" disabled={saving || !dirty}>{saving ? "Saving…" : "Save changes"}</button>}
        </>}
      </div>
    </div>}>
    <form id={id} className={styles.form} onSubmit={save} noValidate aria-busy={saving}>
      {error && <p tabIndex={-1} role="alert" ref={alert}>{error}</p>}
      <fieldset disabled={saving || Boolean(confirm)} className={styles.editFields}>
        <MobileNumberField name="phone" label="Phone (optional)" className={styles.phone} required={false}
          defaultValue={initialPhone} autoComplete="off"
          validateOnChange onDraftChange={() => setPhoneChanged(true)} />
        <label className={styles.field}>Address
          <textarea rows={2} maxLength={400} autoComplete="off" value={address} onChange={event => setAddress(event.target.value)} />
        </label>
        <label className={styles.field}>Preferences confirmed by the guest
          <textarea rows={3} maxLength={1000} value={preferences} onChange={event => setPreferences(event.target.value)} />
        </label>
      </fieldset>
    </form>
  </DeskSheet>;
}
