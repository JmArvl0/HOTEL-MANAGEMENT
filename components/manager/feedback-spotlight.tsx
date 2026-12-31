"use client";

import { useState } from "react";
import { ArrowUpRight, CircleAlert, MessageSquareQuote, MessagesSquare } from "lucide-react";
import { ReviewPager, ReviewPhoto, ReviewQuote, ReviewReader } from "@/components/booking/review-reader";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { ManagerOutlook } from "@/lib/manager-outlook";
import styles from "./feedback-spotlight.module.css";

const day = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
const date = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });

export function FeedbackSpotlight({ reviews }: { reviews: ManagerOutlook["reviews"] }) {
  const [lowOnly, filter] = useState(false);
  const [selected, select] = useState<string>();
  const [open, show] = useState(false);
  // The rolling average and the latest submissions cover different time periods.
  const recent = reviews.items.map(review => ({ ...review, stayLabel: date.format(new Date(review.createdAt)) }));
  const low = recent.filter(item => item.rating <= 2);
  const queue = lowOnly ? low : [...low, ...recent.filter(item => item.rating > 2)];
  const index = Math.max(0, queue.findIndex(item => item.id === selected));
  const current = queue[index];
  const choose = (i: number) => select(queue[i].id);
  const change = (low: boolean) => { filter(low); select(undefined); };

  return <section className={"si-box " + styles.panel} aria-label="Guest feedback">
    <div className="si-heading">
      <h2><MessageSquareQuote size={18} aria-hidden />Guest feedback</h2>
      <small>{reviews.average == null ? "No ratings" : reviews.average.toFixed(1) + " / 5 · " + reviews.count + (reviews.count === 1 ? " review" : " reviews")} · Last {reviews.days} days</small>
    </div>
    {!recent.length ? <p className="hb-note">No guest reviews yet.</p> : <div className={styles.content}>
      <SlidingRail role="group" active={lowOnly ? "low" : "latest"} aria-label="Review filter">
        <button type="button" aria-pressed={!lowOnly} onClick={() => change(false)}><MessagesSquare size={16} aria-hidden />Latest</button>
        <button type="button" aria-pressed={lowOnly} onClick={() => change(true)}><CircleAlert size={16} aria-hidden />Low ratings</button>
      </SlidingRail>
      {recent.length > 1 && <p className={styles.note}>
        {lowOnly ? "1–2 stars in recent reviews" : "Recent ratings · Oldest to newest"}
      </p>}
      {!lowOnly && recent.length > 1 && <div className={styles.plot} role="group" aria-label="Latest ratings, oldest to newest">
        {[...recent].reverse().map(review => <button type="button" key={review.id} aria-pressed={current?.id === review.id}
          aria-label={review.rating + " out of 5 stars · " + review.guestName + " · " + review.stayLabel}
          data-low={review.rating <= 2} onClick={() => select(review.id)}>
          <span><i style={{ height: review.rating * 20 + "%" }} /></span>
          <b>{review.rating}/5</b>
          <time dateTime={review.createdAt}>{day.format(new Date(review.createdAt))}</time>
        </button>)}
      </div>}
      {current ? <>
        <div aria-live="polite" className={styles.selection}>
          <div className={styles.thumbnail}><ReviewPhoto roomType={current.roomType} /></div>
          <ReviewQuote review={current} staff />
        </div>
        <div className={styles.actions}>
          <button type="button" onClick={() => show(true)}>Read review <ArrowUpRight size={16} aria-hidden /></button>
          <ReviewPager index={index} count={queue.length} choose={choose} />
        </div>
        {open && <ReviewReader staff reviews={queue} index={index} choose={choose} close={() => show(false)} />}
      </> : <p role="status">No 1–2 star ratings in recent reviews.</p>}
    </div>}
  </section>;
}
