"use client";

import { Camera, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Modal } from "./Modal";
import { PhotoFrame, useMyProfilePhoto } from "./profile-photo";

const maxBytes = 5 * 1024 * 1024;
const photoHint = "JPG, PNG or WebP up to 5 MB";

// Decode a single frame and send only the cropped, metadata-free thumbnail.
export async function preparePhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > maxBytes) {
    throw new Error("Choose a " + photoHint + ".");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const size = Math.min(bitmap.width, bitmap.height);
    const side = Math.min(size, 320);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx || !side) throw new Error("Image unavailable");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, side, side);
    const encoded = canvas.toDataURL("image/webp", 0.91);
    return encoded.startsWith("data:image/webp;") ? encoded : canvas.toDataURL("image/jpeg", 0.93);
  } finally {
    bitmap.close();
  }
}

export function ProfilePhotoSettings() {
  const { store, photo } = useMyProfilePhoto();
  const input = useRef<HTMLInputElement>(null);
  const [fileKey, resetInput] = useState(0);
  const hintId = useId();
  const [draft, setDraft] = useState<string | null | undefined>();
  const [reading, read] = useState(false);
  const [saving, save] = useState(false);
  const [error, warn] = useState("");
  const [status, report] = useState("");
  const busy = reading || saving;
  const open = draft !== undefined;

  function close() {
    if (busy) return;
    setDraft(undefined);
    warn("");
  }

  async function choose(file?: File) {
    if (!file || busy) return;
    warn("");
    report("");
    read(true);
    try {
      setDraft(await preparePhoto(file));
    } catch {
      warn("Choose a readable " + photoHint + ".");
    } finally {
      read(false);
    }
  }

  async function submit() {
    if (!store || draft === undefined || busy) return;
    save(true);
    warn("");
    try {
      await store.save(draft);
      setDraft(undefined);
      report(draft ? "Profile photo saved." : "Profile photo removed.");
    } catch {
      warn("We couldn’t confirm the update. Try again or reload to check your photo.");
    } finally {
      save(false);
    }
  }

  return <div className="profile-photo-settings">
    <PhotoFrame photo={photo} size={68} />
    <div className="photo-controls">
      <h3>Profile photo</h3>
      <input key={fileKey} hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Profile image"
        onChange={e => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          // The hidden input never receives focus. Release the parent Settings
          // dialog's dirty field after handing the file to the preview.
          resetInput(value => value + 1);
          void choose(file);
        }} />
      <div className="photo-actions">
        {photo === false ? <button type="button" className="btn btn-soft" onClick={() => store?.retry()}>Retry photo</button> : <>
          <button type="button" className="btn btn-soft" aria-describedby={hintId} disabled={!store || busy || photo === undefined}
            onClick={() => input.current?.click()}>
            <Camera size={16} aria-hidden="true" />{reading ? "Reading…" : photo ? "Change photo" : "Add photo"}
          </button>
          {photo && <button type="button" className="btn btn-soft" disabled={busy}
            onClick={() => { report(""); warn(""); setDraft(null); }}>
            <Trash2 size={16} aria-hidden="true" />Remove
          </button>}
        </>}
      </div>
      <small id={hintId}>{photo === false ? "Couldn’t load your photo." : photoHint}</small>
      {status && <div role="status">{status}</div>}
      {!open && error && <div role="alert">{error}</div>}
    </div>
    {open && <Modal size="sm" isOpen onClose={close} className="profile-photo-dialog"
      title={draft ? "Photo preview" : "Remove profile photo?"}
      closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy} unsaved={!!draft && !saving}
      footer={<>
        <button type="button" className="btn btn-soft" disabled={busy} onClick={close}>Cancel</button>
        <button type="button" className={draft ? "btn btn-accent" : "btn btn-danger"} disabled={busy} onClick={() => void submit()}>
          {saving ? "Saving…" : draft ? "Save photo" : "Confirm removal"}
        </button>
      </>}>
      <div className="profile-photo-preview">
        <PhotoFrame photo={draft} size={132} />
        {draft ? <button type="button" className="btn btn-soft" disabled={busy} onClick={() => input.current?.click()}>
          <Camera size={16} aria-hidden="true" />{reading ? "Reading…" : "Choose another"}
        </button> : <p>Your account will show the profile icon.</p>}
        {error && <div role="alert">{error}</div>}
      </div>
    </Modal>}
  </div>;
}
