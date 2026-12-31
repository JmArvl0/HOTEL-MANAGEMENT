import Image from "next/image";
import { ReviewScope, Stars } from "./review-reader";
import { Banknote, CreditCard, Star } from "lucide-react";
import type { BookingReviews, PublishedReview, RatingSummary } from "@/lib/stay-reviews";
import "./booking-trust.css";

const reviewWord = (count: number) => `${count} ${count === 1 ? "review" : "reviews"}`;

export { Stars };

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

export function GuestReviews({ id, title, summary, reviews, scope, rooms, catalog }: {
  id: string; title: string; summary: RatingSummary; reviews: PublishedReview[]; scope?: string;
  rooms?: { name: string; photos: string[] }[];
  catalog?: Pick<BookingReviews, "byType" | "latestByType">;
}) {
  if (!summary.count || !reviews.length) return null;
  const options = catalog && rooms?.map(({ name }) => ({
    name, summary: catalog.byType[name], reviews: catalog.latestByType[name] ?? [],
  }));
  return <ReviewScope id={id} title={title} summary={summary} reviews={reviews} scope={scope}
    photos={Object.fromEntries((rooms ?? []).map(room => [room.name, room.photos.find(url => url.trim()) || ""]))}
    options={options} />;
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
