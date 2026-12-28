"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight, ClipboardList, Inbox, RefreshCw, Search, SlidersHorizontal, ArrowUpRight, X } from "lucide-react";
import { HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import { waitingSince } from "@/lib/approval-display";
import { type ApprovalRow } from "@/lib/approval-workflow";
import { ApprovalIcon } from "./approval-art";
import { CaseFlag, identity } from "./approval-context";
import styles from "./staff-booking-dialog.module.css";
import "./approval-workspace.css";

type Choice = { value: string; label: string; count?: number };

export function BriefTools({ title, subtitle, loading, refresh, children, queueLabel, options, active, select,
  query, changeQuery, filterCount, reset, filters, results, owner, extra }: {
  title: string; subtitle?: string; loading: boolean; refresh: () => void; children?: ReactNode;
  queueLabel: string; options: Choice[]; active: string; select: (value: string) => void;
  query: string; changeQuery: (s: string) => void; filterCount: number; reset: () => void;
  filters: ReactNode; results: string; owner?: boolean; extra?: ReactNode;
}) {
  const [expanded, show] = useState(false);
  const id = useId();
  return <>
    <header className="ab-title">
      <div><h1>{title}</h1>{subtitle && <small>{subtitle}</small>}</div>
      <div className="ab-buttons">
        <button className="ab-button ab-square" type="button" aria-label={owner ? "Refresh decisions" : "Refresh approvals"}
          disabled={loading} title="Refresh" onClick={refresh}><RefreshCw size={17} aria-hidden="true" /></button>
        {extra}
      </div>
    </header>
    {children}
    <div className="ab-toolbar">
      <HavenFilterBadges label={queueLabel} value={active} onChange={select} options={options} />
      <div className="ab-search">
        <HavenSearchInput label={owner ? "Search exceptions" : "Search approvals"} value={query} onValueChange={changeQuery}
          placeholder={owner ? "Search cases" : "Search requests"} debounceMs={160} />
        <button type="button" className="ab-button ab-square" aria-label="Filters" title="Filters"
          aria-expanded={expanded} aria-controls={id} onClick={() => show(!expanded)}>
          <SlidersHorizontal size={17} />{filterCount > 0 && <b>{filterCount}</b>}
        </button>
      </div>
      <div id={id} hidden={!expanded} className="ab-filters">{expanded && filters}</div>
      <div className={query || filterCount ? "ab-result" : "sr-only"}>
        <span role="status">{results}</span>
        {(query || filterCount > 0) && <button type="button" className="ab-link" onClick={reset}><X size={15}/>Clear filters</button>}
      </div>
    </div>
  </>;
}

function RequestButton({ row, current, select, tracking, now }: {
  row: ApprovalRow; current?: boolean; select: () => void; tracking: boolean; now?: number;
}) {
  const wait = waitingSince(row.item.owner_escalated_at && now != null ? row.item.owner_escalated_at : row.item.requested_at, now);
  return <button type="button" className="ab-row" aria-current={current || undefined} onClick={select}>
    <ApprovalIcon row={row} />
    <span className="ab-copy">
      <strong>{tracking ? row.item.reason || row.title : row.title}</strong>
      <small>{tracking ? row.step : identity(row) || row.reference}</small>
    </span>
    {row.urgent ? <CaseFlag row={row} priority /> : row.review || row.pending && (tracking || now != null)
      ? <small>{wait}</small> : <CaseFlag row={row} />}
    <ChevronRight size={16} aria-hidden="true"/>
  </button>;
}

function Picker({ rows, selected, select, close, tracking, now }: {
  rows: ApprovalRow[]; selected: ApprovalRow; select: (id: string) => void; close: () => void; tracking: boolean; now?: number;
}) {
  const [term, search] = useState("");
  const [page, turn] = useState(() => Math.floor(rows.indexOf(selected) / 8) + 1);
  const list = paginateTableRows(rows.filter(row => row.search.includes(term.trim().toLowerCase())), page, 8);
  const input = useRef<HTMLInputElement>(null);
  return <Modal isOpen onClose={close} title="Request queue" initialFocusRef={input} confirmDiscard={false}
    className={styles.dialog + " " + styles.editor + " desk-sheet ab-sheet"}
    footer={<div className={styles.footer}>
      {list.pageCount > 1 && <TablePagination {...list} noun="requests" onPageChange={turn} />}
      <button className="ab-button" type="button" onClick={close}>Close</button>
    </div>}>
    <div className={styles.form}>
      <label className={styles.field}><span><Search size={16} /> Search this queue</span>
        <input ref={input} type="search" placeholder={tracking ? "Reason or status" : "Guest, room or request"}
          value={term} onChange={e => { search(e.target.value); turn(1); }} />
      </label>
      <div key={list.page} className="ab-picker">
        {list.rows.map(row => <RequestButton key={row.id} row={row} select={() => select(row.id)}
          current={row.id === selected.id} tracking={tracking} now={now} />)}
        {!list.rows.length && <p role="status">No matching requests.</p>}
      </div>
    </div>
  </Modal>;
}

/** Opening another record changes only the selection, never priority order or ownership. */
export function ApprovalBrief<T extends ApprovalRow>({ rows, children, tracking = false, now }: {
  rows: T[]; children: (row: T, queue: ReactNode) => ReactNode; tracking?: boolean; now?: number;
}) {
  const [selected, pick] = useState(rows[0]?.id);
  const [picker, show] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const current = rows.find(row => row.id === selected) ?? rows[0];
  if (current && selected !== current.id) pick(current.id);
  if (!current) return null;
  const rest = rows.filter(row => row !== current).slice(0, 5);
  function select(id: string) {
    pick(id);
    show(false);
    requestAnimationFrame(() => {
      const heading = host.current?.querySelector("article h2");
      if (heading instanceof HTMLElement) {
        heading.focus({ preventScroll: true });
        host.current?.scrollIntoView?.({ block: "nearest" });
      }
    });
  }
  return <div ref={host} className="ab-layout" data-single={!rest.length}>
    {children(current, !!rest.length && <button className="ab-link ab-jump" type="button" aria-haspopup="dialog" onClick={() => show(true)}>
      <ClipboardList size={16}/> Queue · {rows.length}
    </button>)}
    <section className="ab-up ab-paper" aria-label="Request inbox">
      <header><h2>{tracking ? "Other reports" : "Up next"}</h2>
        {!!rest.length && <button type="button" className="ab-link" onClick={() => show(true)} aria-haspopup="dialog">
          View all <ArrowUpRight size={16}/>
        </button>}
      </header>
      {rest.map(row => <RequestButton key={row.id} row={row} tracking={tracking} now={now} select={() => select(row.id)} />)}
      {!rest.length && <p className="ab-empty"><Inbox size={18} />No other requests in this view</p>}
    </section>
    {picker && <Picker rows={rows} selected={current} tracking={tracking} now={now} select={select} close={() => show(false)} />}
  </div>;
}
