import { useId, type ComponentProps, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";

/** The parts of a dialog body, styled in Modal.css. Put the answer first, then its rows, then one note. */
export function ModalAnswer({ label, value, text, children }: {
  label?: ReactNode; value: ReactNode;
  /** Set when the value is words or a date instead of an amount. */
  text?: boolean; children?: ReactNode;
}) {
  return <div className="modal-answer">
    {label && <p>{label}</p>}
    <p className="modal-answer-value" data-size={text ? "text" : undefined}>{value}</p>
    {children && <p>{children}</p>}
  </div>;
}

export type ModalRow = [label: string, value: ReactNode];

export function ModalRows({ rows }: { rows: (ModalRow | false | null | undefined | "" | 0)[] }) {
  const shown = rows.filter((row): row is ModalRow => Boolean(row));
  return shown.length ? <dl className="modal-rows">{shown.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null;
}

export function ModalNote({ id, title, tone, role, children }: {
  id?: string; title?: ReactNode; tone?: "ok" | "warn" | "bad"; role?: "status" | "alert"; children?: ReactNode;
}) {
  return <p id={id} className="modal-note" data-tone={tone} role={role}>{title && <strong>{title}</strong>}{children}</p>;
}

/** One question answered by tapping a tile. Native radios keep the keyboard and screen reader behavior. */
export function ModalTiles({ legend, hideLegend, options, value, onChange, disabled, columns }: {
  legend: string; hideLegend?: boolean; value: string; onChange: (value: string) => void; disabled?: boolean; columns?: 1;
  options: { value: string; label: ReactNode; hint?: ReactNode; disabled?: boolean }[];
}) {
  const name = useId();
  return <fieldset className="modal-tiles" data-columns={columns} disabled={disabled}>
    <legend className={hideLegend ? "sr-only" : undefined}>{legend}</legend>
    {options.map(option => <label key={option.value} className="modal-tile">
      <input type="radio" className="sr-only" name={name} value={option.value} checked={value === option.value} disabled={option.disabled} onChange={() => onChange(option.value)} />
      <strong>{option.label}</strong>
      {option.hint && <small>{option.hint}</small>}
    </label>)}
  </fieldset>;
}

/** Quick answers. A null value means nothing is chosen yet. */
export function ModalChips({ label, options, value, onChange, disabled }: {
  label: string; value: string | null; onChange: (value: string) => void; disabled?: boolean;
  options: { value: string; label: ReactNode }[];
}) {
  const id = useId();
  return <div className="modal-chip-group" role="group" aria-labelledby={id}>
    <p id={id} className="modal-label">{label}</p>
    <div className="modal-chips">{options.map(option => <button key={option.value} type="button" disabled={disabled}
      aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}</div>
  </div>;
}

/** What happened, in order. An open step is still waiting. */
export function ModalTimeline({ steps }: { steps: { title: ReactNode; value?: ReactNode; text?: ReactNode; open?: boolean }[] }) {
  return <ol className="modal-timeline">{steps.map((step, index) => <li key={index} data-open={step.open || undefined}>
    <p><strong>{step.title}</strong>{step.value != null && <span>{step.value}</span>}</p>
    {step.text && <small>{step.text}</small>}
  </li>)}</ol>;
}

type ActionProps = { title: ReactNode; hint?: ReactNode; end?: ReactNode; primary?: boolean };
/** One full-width next step. Put them inside a `modal-actions` list, the main one first. */
export function ModalAction({ title, hint, end = <ArrowRight size={18} aria-hidden="true" />, primary, ...button }: ActionProps & Omit<ComponentProps<"button">, "title">) {
  return <button type="button" className="modal-action" data-primary={primary || undefined} {...button}>
    <span>{title}{hint && <small>{hint}</small>}</span>{end}
  </button>;
}

/** Now and after, side by side. */
export function ModalChange({ before, after }: { before: ModalSide; after: ModalSide }) {
  return <dl className="modal-change">{[before, after].map(side => <div key={side.label}>
    <dt>{side.label}</dt><dd>{side.value}</dd>{side.text && <dd className="modal-change-text">{side.text}</dd>}
  </div>)}</dl>;
}
type ModalSide = { label: string; value: ReactNode; text?: ReactNode };

type Tone = "ok" | "warn" | "bad";

/** The side of a dialog shows the thing being changed, as it will be. These are those things. */

/** A bill. The `hot` line is the one this dialog adds. */
export function SideSlip({ title, sub, lines, total }: {
  title: ReactNode; sub?: ReactNode; lines: { label: ReactNode; note?: ReactNode; value: ReactNode; hot?: boolean }[]; total?: ModalRow;
}) {
  return <div className="side-slip"><strong>{title}</strong>{sub && <small>{sub}</small>}
    <dl>{lines.map((line, index) => <div key={index} data-hot={line.hot || undefined}><dt>{line.label}{line.note && <small>{line.note}</small>}</dt><dd>{line.value}</dd></div>)}
      {total && <div className="side-slip-total"><dt>{total[0]}</dt><dd>{total[1]}</dd></div>}</dl>
  </div>;
}

/** A room door, or the key card given to a guest. */
export function SideRoom({ room, top, line, status, tone, card }: {
  room: ReactNode; top?: ReactNode; line?: ReactNode; status?: ReactNode; tone?: Tone; card?: boolean;
}) {
  return <div className="side-room" data-card={card || undefined}>{top && <span>{top}</span>}<b>{room || "?"}</b>{line && <span>{line}</span>}
    {status && <em data-tone={tone}>{status}</em>}</div>;
}

/** The slip a team receives. */
export function SideTicket({ to, level, tone, text, empty, from }: { to: ReactNode; level?: ReactNode; tone?: Tone; text?: string; empty: string; from?: ReactNode }) {
  return <div className="side-ticket"><p className="side-ticket-to"><strong>{to}</strong>{level && <span data-tone={tone}>{level}</span>}</p>
    <p className="side-ticket-text" data-empty={!text?.trim() || undefined}>{text?.trim() || empty}</p>{from && <small>{from}</small>}</div>;
}

/** The shared cash drawer. */
export function SideDrawer({ label, value }: { label: ReactNode; value: ReactNode }) {
  return <div className="side-drawer"><p>{label}</p><p className="modal-aside-value">{value}</p><div aria-hidden="true"><i /><i /><i /><i /><i /></div></div>;
}

/** Where a ride starts and ends. */
export function SideRoute({ stops }: { stops: { place: ReactNode; note?: ReactNode }[] }) {
  return <ol className="side-route">{stops.map((stop, index) => <li key={index}><strong>{stop.place}</strong>{stop.note && <small>{stop.note}</small>}</li>)}</ol>;
}
