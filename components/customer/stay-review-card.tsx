"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Eye, Star } from "lucide-react";
import { ReviewPhoto, ReviewQuote } from "@/components/booking/review-reader";
import { Modal } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import styles from "./stay-review-card.module.css";

export type ExistingReview = { rating: number; comment: string } | null;
type Props = {
  reservationId: string; existing: ExistingReview; unavailable?: boolean;
  guestName: string; roomType: string; stayLabel: string; photo?: string; privateDates?: string; illustrativePhoto?: boolean;
};

const ratings = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

function Postmark() {
  return <svg className={styles.mark} aria-hidden="true" viewBox="0 0 168 96" fill="none" stroke="currentColor" strokeWidth="1.45">
    <path d="M1 44Q16 37 33 43T68 43T102 43M1 53Q16 46 33 52T68 52T102 52M1 62Q16 55 33 61T68 61T102 61"/>
    <circle cx="122" cy="47" r="42"/><circle cx="122" cy="47" r="37"/>
    <path d="M96 51h52m-42-5a16 16 0 0 1 32 0m-16-26v6m-16-1 4 5m-13 6 7 2m34-13-4 5m13 6-7 2m-37 17h38m-30 4h22"/>
    <text x="123" y="74" textAnchor="middle" stroke="none" fill="currentColor" fontSize="10" fontWeight="700" letterSpacing="1.6">HAVEN</text>
  </svg>;
}

export function StayReviewCard({ reservationId, existing, guestName, roomType, stayLabel, photo, illustrativePhoto, privateDates, unavailable }: Props) {
  const [rating, rate] = useState(0);
  const [hover, highlight] = useState(0);
  const [comment, write] = useState("");
  const [saved, setSaved] = useState<ExistingReview>(null);
  const [failed, setFailed] = useState(unavailable);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, show] = useState<"privacy" | "preview" | null>(null);
  const firstStar = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const published = existing ?? saved;
  const draft = { rating, comment: comment.trim() };
  const review = { ...(published ?? draft), roomType, stayLabel, guestName };

  function preview(event: FormEvent) {
    event.preventDefault();
    if (!rating) {
      setError("Choose a star rating.");
      firstStar.current?.focus();
    } else if (draft.comment.length < 10) {
      setError("Write at least 10 characters.");
      field.current?.focus();
    } else {
      setError("");
      show("preview");
    }
  }

  async function retry() {
    setBusy(true);
    try {
      const response = await fetchPublic("/api/account/reviews?reservationId=" + encodeURIComponent(reservationId));
      const body = await readResponse(response);
      if (!response.ok || body.data === undefined) throw new Error();
      setSaved(body.data);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (busy || published || dialog !== "preview") return;
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic("/api/account/reviews", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reservationId, ...draft }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        if (response.status === 409) {
          show(null);
          await retry();
          setError(body.error || "Unable to publish this review.");
          return;
        }
        throw new Error(body.error ?? "Unable to save your review.");
      }
      if (body.data?.ok !== true) throw new Error("Unable to confirm your review.");
      setSaved(draft);
      show(null);
    } catch (cause) {
      setError(userMessage(cause, "Unable to save your review."));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (!busy) { show(null); setError(""); }
  }

  return <section className={styles.postcard} aria-label={published ? "Your review" : "Review your stay"}>
    <div className={styles.picture}>
      <ReviewPhoto photo={photo} roomType={roomType} illustrative={illustrativePhoto} />
      <div className={styles.caption}>
        <div>
          {!published && <span className={styles.verified}><BadgeCheck size={15} aria-hidden />Verified stay</span>}
          <b>{roomType}</b><span>{privateDates ?? stayLabel}</span>
        </div>
        <Postmark />
      </div>
    </div>
    <div className={styles.copy}>
      {published ? <>
        <h2><span role="status">{saved ? "Review published" : "Your stay review"}</span></h2>
        <ReviewQuote review={review} full />
        <p>One review per stay. Published reviews are final.</p>
        <Link href="/#reviews">Open guestbook <ArrowRight size={17} aria-hidden /></Link>
      </> : failed ? <>
        <h2>Your stay review</h2>
        <p role="alert">We couldn’t load your review.</p>
        <button className={styles.primary} type="button" disabled={busy} onClick={retry}>{busy ? "Checking…" : "Try again"}</button>
      </> : <>
        <h2>How was your stay?</h2>
        <form onSubmit={preview}>
          <fieldset>
            <legend>Your rating</legend>
            <div className={styles.choices} onPointerLeave={() => highlight(0)}>
              {[1, 2, 3, 4, 5].map(star => <label key={star} data-lit={star <= (hover || rating)}
                onPointerEnter={e => { if (e.pointerType === "mouse") highlight(star); }}>
                <input type="radio" ref={star === 1 ? firstStar : undefined} name="rating" value={star}
                  aria-label={star + (star === 1 ? " star" : " stars") + " · " + ratings[star]}
                  checked={rating === star} onChange={() => { rate(star); highlight(0); setError(""); }} />
                <Star size={30} strokeWidth={1.5} aria-hidden />
              </label>)}
              <b>{ratings[hover || rating]}</b>
            </div>
          </fieldset>
          <div>
            <label htmlFor={id}>Your review</label>
            <textarea ref={field} id={id} rows={4} maxLength={1000} value={comment} aria-describedby={id + "-limits"}
              placeholder="What stood out about your stay?" onChange={event => { write(event.target.value); setError(""); }} />
            <div className={styles.limits} id={id + "-limits"}>
              <span>{draft.comment.length < 10 ? "10 characters minimum" : "Keep personal details private."}</span>
              <span>{comment.length} / 1,000</span>
            </div>
          </div>
          {!dialog && error && <p role="alert">{error}</p>}
          <button className={styles.privacy} type="button" onClick={() => show("privacy")}>
            <Eye size={17} aria-hidden /><span>Published as <b>{guestName}</b> · What’s public?</span>
          </button>
          <button className={styles.primary} type="submit" disabled={busy}>Preview review <ArrowRight size={17} aria-hidden /></button>
        </form>
      </>}
    </div>
    {dialog && <Modal isOpen onClose={close} size="sm" title={dialog === "preview" ? "Preview review" : "What’s public?"} focusableBody
      showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}
      footer={dialog === "preview" ? <>
        <button className="btn btn-soft" type="button" disabled={busy} onClick={close}>Edit review</button>
        <button className="btn btn-accent" type="button" disabled={busy} onClick={publish}>{busy ? "Publishing…" : "Publish review"}</button>
      </> : <button className="btn btn-soft" type="button" onClick={close}>Back to review</button>}>
      <div className={styles.explain}>
        {dialog === "preview" ? <>
          <ReviewPhoto photo={photo} roomType={roomType} illustrative={illustrativePhoto} />
          <ReviewQuote review={review} full />
        </> : <>
          <p>Your rating and comment can appear on Haven’s website with <b>{guestName}</b>, the room type and checkout month.</p>
          <p>We leave out your contact details, room number and booking reference. Keep them out of your comment too.</p>
        </>}
        <p>One public review per stay. You can’t edit it after publishing.</p>
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>}
  </section>;
}
