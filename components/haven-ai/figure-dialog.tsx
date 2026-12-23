"use client";

import type { RefObject } from "react";
import { Modal } from "@/components/ui/Modal";
import type { Figure, When } from "@/lib/ai/hotel-figures";

const zone = { timeZone: "Asia/Manila" } as const;
export const timeOf = (at: string) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...zone });
export const dayOf = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", ...zone });
export const WHEN: Record<When, string> = { now: "Right now", today: "Rest of today", tomorrow: "Tomorrow", soon: "Next 3 nights" };
export const NOT_CHECKED = "Could not be checked";
/** A dash is a forecast without enough history. It is neither zero nor a failed read. */
export const shown = (value: number | null) => value === null ? "–" : value.toLocaleString("en-US");

/** Where one figure comes from, how it is counted and when it was read. */
export function FigureDialog({ figure, busy, retry, back, open, opener, onClose }: { figure: Figure; busy: boolean; retry: () => void; back?: () => void; open?: { name: string; go: () => void }; opener: RefObject<HTMLElement | null>; onClose: () => void }) {
  const reading = figure.state === "read" ? figure.reading : undefined;
  return <Modal isOpen onClose={onClose} returnFocusRef={opener} title={figure.label} description={WHEN[figure.when]} headerVariant="plain" className="staff-task-dialog ax-dialog hs-dialog"
    footer={<div className="staff-task-actions hr-foot">{back && <button type="button" className="btn btn-soft" onClick={back}>Back to the answer</button>}
      {figure.state === "failed" && <button type="button" className="btn btn-soft" disabled={busy} onClick={retry}>{busy ? "Checking…" : "Try again"}</button>}
      {open && <button type="button" className="btn btn-accent" onClick={open.go}>Open {open.name}</button>}</div>}>
    <div className="hs-form hf-form ha-form">
      <div className="hf-owed" data-key={reading?.tone ?? "gone"} role="status"><span>{reading ? figure.forecast ? "Forecast" : "On record" : figure.state === "failed" ? NOT_CHECKED : "Checking"}</span>
        <b>{reading ? reading.value === null ? reading.say : shown(reading.value) : "No figure"}</b>
        <small>{reading ? reading.value === null ? "This is not zero." : reading.say : figure.state === "failed" ? `This is not zero. The last try was at ${timeOf(figure.tried)}.` : "One moment."}</small></div>
      {reading && <ul className="hf-bill" aria-label="What makes up this figure">{reading.lines.map(([name, value]) => <li key={name}><span>{name}</span><b>{value}</b></li>)}</ul>}
      <dl className="ha-trace"><div><dt>How it is counted</dt><dd>{figure.how}</dd></div>
        <div><dt>Where it comes from</dt><dd>{figure.from}{reading && `, read at ${timeOf(reading.at)} on ${dayOf(reading.at)}`}</dd></div>
        {reading?.basis && <div><dt>How sure it is</dt><dd>{reading.basis}</dd></div>}</dl>
    </div></Modal>;
}
