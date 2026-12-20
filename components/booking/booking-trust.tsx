import Image from "next/image";
import { BadgeCheck, Banknote, CreditCard, Star } from "lucide-react";
import type { PublishedReview, RatingSummary } from "@/lib/stay-reviews";
import "./booking-trust.css";

const reviewWord = (count: number) => `${count} ${count === 1 ? "review" : "reviews"}`;

export function Stars({ rating, size = 15 }: { rating: number; size?: number }) {
  const rounded = Math.round(rating);
  return <span className="trust-stars" role="img" aria-label={`${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map(star => <Star key={star} size={size} aria-hidden="true" fill={star <= rounded ? "currentColor" : "none"} />)}
  </span>;
}

/** One line under a room type: average rating from completed stays of that type. */
export function RatingBadge({ summary }: { summary?: RatingSummary }) {
  if (!summary?.count) return null;
  return <span className="trust-rating">
    <Star size={14} aria-hidden="true" fill="currentColor" />
    <b>{summary.average.toFixed(1)}</b>
    <span>· {reviewWord(summary.count)}</span>
    <span className="trust-sr">from verified stays</span>
  </span>;
}

export function GuestReviews({ id, title, summary, reviews, scope }: {
  id: string; title: string; summary: RatingSummary; reviews: PublishedReview[]; scope?: string;
}) {
  if (!summary.count || !reviews.length) return null;
  return <section className="trust-reviews" aria-labelledby={id}>
    <header>
      <div>
        <h2 id={id}>{title}</h2>
        <p>{scope ?? "From guests who completed a stay with us."}</p>
      </div>
      <div className="trust-score">
        <strong>{summary.average.toFixed(1)}</strong>
        <span><Stars rating={summary.average} /><small>{reviewWord(summary.count)}</small></span>
      </div>
    </header>
    <ul>
      {reviews.map(review => <li key={review.id}>
        <Stars rating={review.rating} size={14} />
        <p>“{review.comment}”</p>
        <footer>
          <b>{review.guestName}</b>
          <span>{review.roomType}{review.stayLabel ? ` · ${review.stayLabel}` : ""}</span>
          <span className="trust-verified"><BadgeCheck size={13} aria-hidden="true" />Verified stay</span>
        </footer>
      </li>)}
    </ul>
  </section>;
}

/** Ways to pay: online wallets for the deposit, cash or card at the hotel for the balance. */
export function PaymentMethods({ online = true }: { online?: boolean }) {
  return <div className="trust-payments" aria-label="Ways to pay">
    {online && <div>
      <span className="trust-pay-label">Deposit online</span>
      <ul>
        <li><Image src="/payments/gcash.avif" alt="GCash" width={78} height={19} unoptimized /></li>
        <li><Image src="/payments/maya.svg" alt="Maya" width={62} height={19} unoptimized /></li>
      </ul>
    </div>}
    <div>
      <span className="trust-pay-label">At the hotel</span>
      <ul>
        <li><CreditCard size={17} aria-hidden="true" />Card</li>
        <li><Banknote size={17} aria-hidden="true" />Cash</li>
      </ul>
    </div>
  </div>;
}
