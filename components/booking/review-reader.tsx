"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, CircleAlert, Star, UserRound } from "lucide-react";
import type { PublishedReview, RatingSummary } from "@/lib/stay-reviews";
import { roomPhotosFor } from "@/lib/room-images";
import { Modal } from "@/components/ui/Modal";
import { RoomPhoto } from "./room-photo";
import styles from "./review-reader.module.css";

export type Review = Omit<PublishedReview, "id">;

export function Stars({ rating, size = 16 }: { rating: number; size?: number }) {
  return <span className={styles.stars} role="img" aria-label={rating + " out of 5 stars"}>
    {[1, 2, 3, 4, 5].map(star => <Star key={star} size={size} aria-hidden="true"
      fill={star <= Math.round(rating) ? "currentColor" : "none"} />)}
  </span>;
}

export function ReviewPhoto({ roomType, photo, illustrative = !photo }: {
  roomType: string; photo?: string; illustrative?: boolean;
}) {
  return <div className={styles.photo}>
    <RoomPhoto src={photo || roomPhotosFor([], roomType, { localSamples: true })[0]} alt="" fill
      sizes="(max-width: 680px) 92vw, (max-width: 1024px) 44vw, 400px" />
    {illustrative && <small>Illustrative photo</small>}
  </div>;
}

export function ReviewQuote({ review, staff, full }: { review: Review; staff?: boolean; full?: boolean }) {
  const low = staff && review.rating <= 2;
  return <div className={styles.quote} data-full={full || undefined}>
    <div className={styles.rating}>
      <Stars rating={review.rating} />
      {low ? <span className={styles.low}><CircleAlert size={15} aria-hidden />{review.rating}/5 · Low rating</span>
        : <span><BadgeCheck size={16} aria-hidden />Verified stay</span>}
    </div>
    <blockquote>{review.comment || "No written comment."}</blockquote>
    <div className={styles.author}>
      <UserRound size={18} aria-hidden />
      <div><b>{review.guestName} · {review.roomType}</b>{review.stayLabel && <span>{review.stayLabel}</span>}</div>
    </div>
  </div>;
}

export function ReviewPager({ index, count, choose }: { index: number; count: number; choose: (value: number) => void }) {
  if (count < 2) return null;
  return <div className={styles.pager}>
    <button type="button" aria-label="Previous review" onClick={() => choose((index + count - 1) % count)}><ArrowLeft size={17} aria-hidden /></button>
    <span>{index + 1} / {count}</span>
    <button type="button" aria-label="Next review" onClick={() => choose((index + 1) % count)}><ArrowRight size={17} aria-hidden /></button>
  </div>;
}

export function ReviewReader({ reviews, index, choose, close, staff, photos }: {
  reviews: PublishedReview[]; index: number; choose: (index: number) => void; close: () => void;
  staff?: boolean; photos?: Record<string, string>;
}) {
  const review = reviews[index];
  return <Modal isOpen={!!review} title="Guest review" onClose={close} size="sm" focusableBody
    footer={reviews.length > 1 ? <ReviewPager index={index} count={reviews.length} choose={choose} /> : undefined}>
    {review && <div className={styles.reader} aria-live="polite">
      <ReviewPhoto roomType={review.roomType} photo={photos?.[review.roomType]} />
      <ReviewQuote review={review} staff={staff} full />
    </div>}
  </Modal>;
}

type ReviewSet = { summary: RatingSummary; reviews: PublishedReview[] };

export function ReviewScope({ id, title, summary, reviews, scope, photos, options }: ReviewSet & {
  id: string; title: string; scope?: string; photos: Record<string, string>;
  options?: (ReviewSet & { name: string })[];
}) {
  const [roomType, select] = useState("");
  const room = options?.find(item => item.name === roomType);
  const available = room && room.reviews.length && room.summary?.count ? room : undefined;
  const { average, count } = available?.summary ?? summary;
  const notice = room && !available ? "No reviews for this room type yet. Showing hotel reviews." : scope;
  return <section className="trust-reviews" aria-labelledby={id}>
    <header>
      <div>
        <h2 id={id}>{title}</h2>
        {notice && <p role="status">{notice}</p>}
      </div>
      {!!options?.length && <select className={styles.selector} aria-label="Reviews by room type" value={room?.name ?? ""}
        onChange={event => select(event.target.value)}>
        <option value="">All room types</option>
        {options.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
      </select>}
      <div className="trust-score" aria-live="polite">
        <strong>{average.toFixed(1)}</strong>
        <span><Stars rating={average} /><small>{count} {count === 1 ? "review" : "reviews"}</small></span>
      </div>
    </header>
    <ReviewGallery key={room?.name} reviews={available?.reviews ?? reviews} photos={photos} />
  </section>;
}

export function ReviewGallery({ reviews, photos }: { reviews: PublishedReview[]; photos?: Record<string, string> }) {
  const [selected, select] = useState<string>();
  if (!reviews.length) return null;
  return <>
    <div className={styles.gallery}>
      <div className={styles.grid + " coast-review-grid"}>
        {reviews.map(review => <article className={styles.card + " coast-review-card"} key={review.id}>
          <ReviewPhoto roomType={review.roomType} photo={photos?.[review.roomType]} />
          <ReviewQuote review={review} />
          <button type="button" aria-label={"Read review by " + review.guestName} onClick={() => select(review.id)}>
            <ArrowUpRight size={19} aria-hidden />
          </button>
        </article>)}
      </div>
    </div>
    {selected && <ReviewReader reviews={reviews} photos={photos} index={reviews.findIndex(r => r.id === selected)}
      choose={index => select(reviews[index].id)} close={() => select(undefined)} />}
  </>;
}
