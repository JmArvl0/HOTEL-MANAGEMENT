import type { ReactNode } from "react";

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

export function ModalNote({ title, tone, role, children }: {
  title?: ReactNode; tone?: "ok" | "warn" | "bad"; role?: "status" | "alert"; children?: ReactNode;
}) {
  return <p className="modal-note" data-tone={tone} role={role}>{title && <strong>{title}</strong>}{children}</p>;
}
