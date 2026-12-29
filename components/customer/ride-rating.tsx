"use client";

import { Modal } from "@/components/ui/Modal";
import { useId, useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import type { RideLegKey } from "@/lib/ride-progress";
import { BAD_RIDE_TAGS, GOOD_RIDE_TAGS, RIDE_STAR_WORDS } from "@/lib/ride-rating";

export function RideRating({ requestId, leg, rated, onSaved }: { requestId: string; leg: RideLegKey; rated: number | null; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<number | null>(null);
  const done = sent ?? rated;
  if (done) return <div className="rt-rate" role="status"><strong>Rated {done} of 5 stars</strong></div>;

  const low = stars > 0 && stars < 4;
  function choose(value: number) {
    // Praise and complaints use different choices, so crossing over clears them.
    if ((value < 4) !== low) setTags([]);
    setStars(value);
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!stars || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetchPublic(`/api/account/transportation/${requestId}/rating`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leg, stars, tags, comment }),
      });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
      setSent(stars); setOpen(false); onSaved();
    } catch (e) { setError(userMessage(e, "We couldn’t save your rating. Please try again.")); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="btn btn-accent" onClick={() => setOpen(true)}><Star size={17} aria-hidden />Rate ride</button>
    <Modal title="Rate your ride" description="Feedback goes to Fleet." isOpen={open} onClose={() => { if (!busy) setOpen(false); }}
      size="sm" className="rt-feedback guest-task-panel" confirmDiscard={false} showCloseButton={!busy} closeOnOverlayClick={!busy} closeOnEscape={!busy}
      footer={<button type="submit" form={id} className="btn btn-accent" disabled={!stars || busy}>{busy ? "Sending…" : "Send rating"}</button>}>
      <form id={id} className="rt-rate" onSubmit={send}>
      <fieldset disabled={busy}>
        <legend>Your rating</legend>
        <div className="rt-stars">
          {[1, 2, 3, 4, 5].map(value => <label key={value} data-lit={value <= stars}>
            <input type="radio" name={`stars-${requestId}-${leg}`} value={value} checked={value === stars} onChange={() => choose(value)}
              aria-label={`${value} ${value === 1 ? "star" : "stars"}, ${RIDE_STAR_WORDS[value]}`} />
            <Star aria-hidden="true" />
          </label>)}
          <span role="status">{RIDE_STAR_WORDS[stars]}</span>
        </div>
        {stars > 0 && <>
          <div className="rt-tags" role="group" aria-label={low ? "What went wrong" : "What went well"}>
            {(low ? BAD_RIDE_TAGS : GOOD_RIDE_TAGS).map(tag => <button key={tag} type="button" aria-pressed={tags.includes(tag)}
              onClick={() => setTags(tags.includes(tag) ? tags.filter(item => item !== tag) : [...tags, tag])}>{tag}</button>)}
          </div>
          <label className="rt-comment">Anything to add? (optional)
            <textarea rows={3} maxLength={500} value={comment} onChange={event => setComment(event.target.value)} />
            <small>Please leave out phone numbers and other contact details.</small>
          </label>
        </>}
      </fieldset>
      {error && <p className="rt-rate-error" role="alert">{error}</p>}
      </form>
    </Modal>
  </>;
}
