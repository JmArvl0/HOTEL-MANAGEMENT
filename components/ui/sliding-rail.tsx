"use client";

import { Children, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import styles from "./sliding-rail.module.css";

/** Only handles placement and motion. Callers retain native button or tab semantics. */
export function SlidingRail({ active, className = styles.rail, markerClass = styles.marker, children, ...props }:
  ComponentPropsWithoutRef<"div"> & { active: string; markerClass?: string }) {
  const count = Children.count(children);
  const list = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);

  // The marker lives in scroll coordinates. It moves for a new selection only,
  // never on initial paint, a sidebar resize or a late font load.
  useLayoutEffect(() => {
    const track = list.current, pill = marker.current;
    if (!track || !pill) return;
    const buttons = Array.from(track.querySelectorAll("button"));
    const selected = buttons.find(button => button.matches('[aria-selected="true"], [aria-pressed="true"], [aria-current="page"]'));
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
      if (x < left + 5 || x + width > right - 5) {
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
  }, [active, count]);

  return <div onKeyDown={event => {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (at < 0) return;
    const next = { Home: 0, End: buttons.length - 1, ArrowLeft: (at + buttons.length - 1) % buttons.length,
      ArrowRight: (at + 1) % buttons.length }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus({ preventScroll: true });
    buttons[next]?.click();
  }} {...props} className={className} ref={list}>
    <span ref={marker} aria-hidden="true" className={markerClass} />
    {children}
  </div>;
}
