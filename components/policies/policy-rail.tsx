"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

/** A grip that sits on a scale from 0 to 1. Drag it, or use the arrow keys. */
export function Grip({ at, label, text, badge, tone, place, onDrag, onStep, onHold, min, max, now }: {
  at: number; label: string; text: string; badge: string; tone: string; place: "top" | "bottom";
  onDrag: (fraction: number) => void; onStep: (toTheRight: number) => void; onHold?: (held: boolean) => void; min: number; max: number; now: number;
}) {
  const grip = useRef<HTMLDivElement>(null), offset = useRef(0);
  const [held, setHeld] = useState(false);
  const hold = (next: boolean) => { setHeld(next); onHold?.(next); };
  const box = () => grip.current!.parentElement!.getBoundingClientRect();
  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    offset.current = event.clientX - (box().left + at * box().width);
    hold(true);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!held) return;
    onDrag(Math.min(1, Math.max(0, (event.clientX - offset.current - box().left) / box().width)));
  }
  function key(event: KeyboardEvent) {
    const right = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1, PageDown: 4, PageUp: -4 }[event.key];
    if (!right) return;
    event.preventDefault(); onStep(right);
  }
  return <div ref={grip} className="policy-grip" data-place={place} data-tone={tone} data-held={held || undefined} data-edge={badge.length > 4 ? at > .94 ? "end" : at < .06 ? "start" : undefined : undefined} style={{ left: `${at * 100}%` }}
    role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={now} aria-valuetext={text}
    onPointerDown={down} onPointerMove={move} onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onKeyDown={key}><b aria-hidden="true">{badge}</b></div>;
}

export type Part = { key: string; from: number; to: number; tone: string; text: string };
export function Lane({ parts, slim }: { parts: Part[]; slim?: boolean }) {
  return <div className="policy-lane" data-slim={slim || undefined} aria-hidden="true">{parts.filter(part => part.to - part.from > .001).map(part =>
    <span key={part.key} data-tone={part.tone} style={{ left: `${part.from * 100}%`, width: `${(part.to - part.from) * 100}%` }}><b>{part.text}</b></span>)}</div>;
}
/** Where a rule was before this edit. */
export const Before = ({ at }: { at: number }) => <i className="policy-was" aria-hidden="true" style={{ left: `${at * 100}%` }} />;
export const Axis = ({ marks }: { marks: { at: number; text: ReactNode; strong?: boolean }[] }) =>
  <div className="policy-axis" aria-hidden="true">{marks.map((mark, index) => <span key={index} data-strong={mark.strong || undefined} data-edge={mark.at < .04 ? "start" : mark.at > .94 ? "end" : undefined} style={{ left: `${mark.at * 100}%` }}>{mark.text}</span>)}</div>;
