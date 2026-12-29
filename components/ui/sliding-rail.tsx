"use client";

import { Children, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./sliding-rail.module.css";

/** Only handles placement and motion. Callers retain native button or tab semantics. */
export function SlidingRail({ active, className, children, onKeyDown, scrollControls = false, ...props }:
  ComponentPropsWithoutRef<"div"> & { active: string; scrollControls?: boolean }) {
  const count = Children.count(children);
  const list = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const prev = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const track = list.current, back = prev.current, more = next.current;
    if (!scrollControls || !track || !back || !more) return;
    const edges = () => {
      back.hidden = track.scrollLeft <= 1;
      more.hidden = track.scrollWidth - track.clientWidth - track.scrollLeft <= 1;
      if (back.hidden && document.activeElement === back) track.querySelector<HTMLElement>("button,a")?.focus({preventScroll:true});
      if (more.hidden && document.activeElement === more) (track.lastElementChild as HTMLElement)?.focus({preventScroll:true});
    };
    edges();
    track.addEventListener("scroll", edges, { passive:true });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(edges) : null;
    observer?.observe(track);
    track.querySelectorAll("button,a").forEach(button => observer?.observe(button));
    return () => {
      track.removeEventListener("scroll", edges);
      observer?.disconnect();
    };
  }, [scrollControls, count]);

  // The marker lives in scroll coordinates. It moves for a new selection only,
  // never on initial paint, a sidebar resize or a late font load.
  useLayoutEffect(() => {
    const track = list.current, pill = marker.current;
    if (!track || !pill) return;
    const buttons = Array.from(track.querySelectorAll<HTMLElement>(":scope > button, :scope > a"));
    const selected = buttons.find(button => button.matches('[aria-selected="true"], [aria-pressed="true"], [aria-current="page"], [aria-current="true"]'));
    pill.hidden = !selected;
    if (!selected) return;
    let previousWidth = track.clientWidth;
    const place = (switching: boolean) => {
      previousWidth = track.clientWidth;
      const x = selected.offsetLeft, width = selected.offsetWidth;
      if (!width) return;
      pill.dataset.slide = String(switching && !!pill.style.width);
      pill.style.transform = `translateX(${x}px)`;
      pill.style.width = `${width}px`;
      const left = track.scrollLeft, right = left + track.clientWidth;
      const inset = scrollControls ? 34 : 5;
      if (x < left + inset || x + width > right - inset) {
        track.scrollLeft = x + (width - track.clientWidth) / 2;
      }
    };
    place(true);
    if (typeof ResizeObserver === "undefined") return;
    // The first observation also fires when the selection changes.
    const observer = new ResizeObserver(() => {
      if (pill.style.width !== `${selected.offsetWidth}px` || previousWidth !== track.clientWidth ||
        pill.style.transform !== `translateX(${selected.offsetLeft}px)`) place(false);
    });
    observer.observe(track);
    buttons.forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [active, count, scrollControls]);

  const track = <div {...props} onKeyDown={event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(":scope > button:not(:disabled), :scope > a[href]"));
    const at = buttons.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    const next = { Home: 0, End: buttons.length - 1, ArrowLeft: (at + buttons.length - 1) % buttons.length,
      ArrowRight: (at + 1) % buttons.length }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus({ preventScroll: true });
    buttons[next]?.click();
  }} className={[styles.rail, className].filter(Boolean).join(" ")} ref={list}>
    <span ref={marker} aria-hidden="true" className={styles.marker} />
    {children}
  </div>;
  if (!scrollControls) return track;
  const scroll = (direction: number) => {
    const el = list.current;
    if (el) el.scrollBy({left: direction * Math.max(100, el.clientWidth - 65)});
  };
  return <div className={styles.frame}>
    {track}
    <button ref={prev} hidden className={styles.previous} type="button" aria-label="Previous tabs" onClick={() => scroll(-1)}><ChevronLeft size={16}/></button>
    <button ref={next} hidden className={styles.more} type="button" aria-label="More tabs" onClick={() => scroll(1)}><ChevronRight size={16}/></button>
  </div>;
}
