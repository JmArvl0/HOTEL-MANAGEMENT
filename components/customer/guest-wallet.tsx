"use client";

import { useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";

export function WalletDialog({ title, description, trigger, children, footer, row = false }: {
  title: string;
  description: string;
  trigger: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  row?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" className={row ? "wallet-entry" : "wallet-primary"}
        ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)}>{trigger}</button>
      {open && <Modal isOpen onClose={() => setOpen(false)} title={title} description={description}
        returnFocusRef={button} className="wallet-dialog" size="md" footer={footer} focusableBody>
        <div className="wallet-detail">{children}</div>
      </Modal>}
    </>
  );
}

type Entry = { key: string; payment?: boolean; receipt?: boolean; row: ReactNode };
const views = [["entries", "All"], ["payments", "Payments"], ["receipts", "Receipts"], ["journal", "Corrections"]] as const;

export function GuestActivity({ entries, journal }: { entries: Entry[]; journal?: ReactNode }) {
  const [view, setView] = useState<typeof views[number][0]>("entries");
  const visible = entries.filter(entry => view === "entries" || (view === "payments" ? entry.payment : entry.receipt));
  return (
    <section className="wallet-panel wallet-activity">
      <header>
        <h2>Folio activity</h2>
        <SlidingRail active={view} role="group" aria-label="Folio sections">
          {views.filter(([key]) => key !== "journal" || journal).map(([key, label]) => (
            <button type="button" key={key} aria-pressed={key === view} onClick={() => setView(key)}>{label}</button>
          ))}
        </SlidingRail>
      </header>
      {view === "journal" && journal ? journal : visible.length ? (
        <ol>{visible.map(entry => <li key={entry.key}>{entry.row}</li>)}</ol>
      ) : <p role="status">{view === "receipts" ? "Receipts appear after payment verification." :
          view === "payments" ? "No payments recorded." : "No activity yet."}</p>}
    </section>
  );
}
