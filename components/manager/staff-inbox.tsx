"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import "./staff-inbox.css";

export const inboxPageSize = 5;
const jumpSize = 50;

export function InboxHeader({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) {
  return <header className="si-heading"><h2><Icon size={17} aria-hidden="true" />{title}</h2><small>{hint}</small></header>;
}

export function InboxEntry({ selected, onSelect, icon, title, subtitle, status, label }: {
  selected: boolean;
  onSelect: (button: HTMLButtonElement) => void;
  icon: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  status: ReactNode;
  label?: string;
}) {
  return <button type="button" className="si-entry" aria-label={label} aria-current={selected || undefined}
    onClick={event => onSelect(event.currentTarget)}>
    {icon}
    <span className="si-copy"><strong>{title}</strong><small>{subtitle}</small></span>
    <span className="si-status">{status}</span>
  </button>;
}

// Keep one selection and one mounted detail while switching between Inbox and Focus.
export function StaffInbox<T extends { id: string }>({ rows, name, noun, title, icon, hint, label, renderEntry, children, listLabel, onNavigate, serverPage, initialId = "" }: {
  rows: T[];
  initialId?: string;
  serverPage?: { number: number; total: number; change: (page: number) => void };
  listLabel?: string;
  onNavigate?: () => void;
  name: string;
  noun: string;
  title: string;
  icon: LucideIcon;
  hint: string;
  label: (row: T) => string;
  renderEntry: (row: T, selected: boolean, select: () => void) => ReactNode;
  children: (row: T) => ReactNode;
}) {
  const [id, setId] = useState(initialId);
  function select(nextId: string) {
    if (nextId !== id) onNavigate?.();
    setId(nextId);
  }
  const detail = useRef<HTMLDivElement>(null);
  const index = Math.max(0, rows.findIndex(row => row.id === id));
  const current = rows[index];
  const next = rows[index + 1];
  // Pin even the first record, so a poll or a priority change cannot swap the task under an action.
  if (current && current.id !== id) setId(current.id);
  const page = paginateTableRows(rows, Math.floor(index / inboxPageSize) + 1, inboxPageSize);
  const start = Math.floor(index / jumpSize) * jumpSize;
  const options = useMemo(() => {
    const end = start + jumpSize;
    const choices = rows.slice(start, end).map((row, i) => ({
      value: row.id, label: `${(serverPage ? (serverPage.number - 1) * inboxPageSize : 0) + start + i + 1} of ${serverPage?.total ?? rows.length} · ${label(row)}`,
    }));
    if (start) choices.unshift({ value: rows[start - 1].id, label: `Earlier ${noun} · Go to ${start}` });
    if (rows[end]) choices.push({ value: rows[end].id, label: `More ${noun} · Go to ${end + 1}` });
    return choices;
  }, [rows, start, label, noun, serverPage]);

  if (!current) return null;
  function advance() {
    select(next.id);
    requestAnimationFrame(() => {
      detail.current?.scrollIntoView?.({ block: "start" });
      detail.current?.querySelector("h2")?.focus({ preventScroll: true });
    });
  }
  const offset = serverPage ? (serverPage.number - 1) * inboxPageSize : 0;
  const hasMore = serverPage && offset + rows.length < serverPage.total;
  return <div className="si-split">
    <section className="si-list si-box" aria-label={title}>
      <InboxHeader icon={icon} title={title} hint={hint} />
      <div className="si-entries" role={listLabel ? "region" : undefined} aria-label={listLabel}>
        {page.rows.map(row => <div key={row.id}>{renderEntry(row, row.id === current.id, () => select(row.id))}</div>)}
      </div>
      {serverPage ? <TablePagination page={serverPage.number} pageCount={Math.ceil(serverPage.total / inboxPageSize)}
        start={offset + 1} end={offset + rows.length} total={serverPage.total} noun={noun} onPageChange={serverPage.change} />
        : <TablePagination {...page} noun={noun} onPageChange={n => select(rows[(n - 1) * inboxPageSize].id)} />}
    </section>
    <div className="si-reading" ref={detail}>
      <nav className="si-focus" aria-label={`Browse ${noun}`}>
        <button type="button" aria-label={`Previous ${name}`} disabled={!index && !offset} onClick={() => index ? select(rows[index - 1].id) : serverPage?.change(serverPage.number - 1)}><ChevronLeft size={17}/></button>
        <HavenSelect value={current.id} ariaLabel={`Jump to ${name}`} options={options} onChange={select} />
        <button type="button" aria-label={`Next ${name}`} disabled={!next && !hasMore} onClick={() => next ? select(next.id) : serverPage?.change(serverPage.number + 1)}><ChevronRight size={17}/></button>
      </nav>
      {children(current)}
      {next && <button type="button" className="si-next" onClick={advance}>
        <span>Up next</span><strong>{label(next)}</strong><ChevronRight size={16} aria-hidden="true" />
      </button>}
    </div>
  </div>;
}
