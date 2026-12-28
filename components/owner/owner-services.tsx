"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronRight, Clock3, TriangleAlert } from "lucide-react";
import type { ReviewItem } from "@/lib/owner-oversight";
import { ServiceArt } from "@/components/shared/service-art";
import { SupplyViewSwitch, type SupplyView } from "@/components/manager/supply-view-switch";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import "./owner-services.css";

const words = (text: string) => text.replaceAll("_", " ");
const roomLabel = (row: ReviewItem) => row.room ? "Room " + row.room : "No room assigned";
const status = (row: ReviewItem) => row.pendingReview ? "To review" : row.status === "open" ? "Ready" : words(row.status);
type Props = { rows: ReviewItem[]; review: (id: string) => void };

// Preserve per-item counts and linked records. Combine only lines with the same state in one submission.
function grouped(rows: ReviewItem[]) {
  const groups = new Map<string, { row: ReviewItem; count: number }>();
  for (const row of rows) {
    const key = JSON.stringify([row.serviceGroup ?? row.id, row.roomId, row.title, row.status, row.pendingReview, row.detail, row.overdue]);
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      if ((row.due ?? Infinity) < (existing.row.due ?? Infinity)) existing.row = row;
    } else groups.set(key, { row, count: 1 });
  }
  return [...groups.values()];
}

export function OwnerRequests({ rows, review, format }: Props & { format: Intl.DateTimeFormat }) {
  const groups = grouped(rows);
  const [selection, select] = useState("");
  const selected = groups.find(({ row }) => row.id === selection) ?? groups[0];
  const queue = useTablePagination(groups.filter(entry => entry !== selected), 5);
  if (!selected) return null;
  const { row, count } = selected;
  return <div className="os-next">
    <article className="os-selected">
      <div>
        <div className="os-state">
          <span>{status(row)}</span>
          {row.overdue && <strong><TriangleAlert size={16} aria-hidden />Overdue</strong>}
        </div>
        <h3>{roomLabel(row)}</h3>
        <p>{words(row.title)}{count > 1 && " · " + count + " items"}</p>
      </div>
      <ServiceArt kind={row.title} />
      {row.detail && <p className="os-impact">{words(row.detail)}</p>}
      <dl>
        {row.created && <div><dt>Reported</dt><dd>{format.format(new Date(row.created))}</dd></div>}
        {row.due != null && <div><dt>{row.overdue ? "Overdue since" : "Due"}</dt><dd>{format.format(row.due)}</dd></div>}
      </dl>
      <button className="si-button" type="button" onClick={() => review(row.id)}>Review issue <ArrowUpRight size={16} aria-hidden /></button>
    </article>
    {groups.length > 1 && <section className="os-queue">
      <h3>Up next</h3>
      {queue.rows.map(({ row: item, count: size }) => <button type="button" key={item.id} onClick={() => select(item.id)}>
        <span><strong>{roomLabel(item)}</strong><small>{words(item.title)}{size > 1 && " · " + size + " items"}</small></span>
        <span className="os-signal" data-late={item.overdue}>{item.overdue ? <><Clock3 size={15} aria-hidden />Overdue</> : status(item)}</span>
        <ChevronRight size={16} aria-hidden />
      </button>)}
      {queue.pageCount > 1 && <TablePagination {...queue} noun="requests" onPageChange={queue.setPage} />}
    </section>}
  </div>;
}

export function OwnerStock({ rows, review, view, change }: Props & { view: SupplyView; change: (value: SupplyView) => void }) {
  const page = useTablePagination(rows, 12);
  const [picked, pick] = useState("");
  function inspect(id: string) { pick(id); review(id); }
  return <div className="os-stock">
    <header><h3>At or below reorder point</h3><SupplyViewSwitch value={view} onChange={change} /></header>
    {view === "Shelves" ? <div className="os-shelves">{page.rows.map(row =>
      <button type="button" key={row.id} data-picked={row.id === picked} onClick={() => inspect(row.id)}>
        <span className="os-meta"><span data-late={row.stock?.quantity === 0}>{row.stock?.quantity === 0 ? "Out of stock" : row.stock?.quantity === row.stock?.minimum ? "At minimum" : "Low stock"}</span><ChevronRight size={16} aria-hidden /></span>
        <ServiceArt kind={row.title} fallback="package" />
        <strong>{row.title}</strong>
        <small>{row.stock ? <>{row.stock.quantity} {row.stock.unit} in stock · Reorder at {row.stock.minimum} {row.stock.unit}</> : row.detail}</small>
      </button>)}</div>
      : <table className="os-log" aria-label="Supply logbook">
        <thead><tr><th scope="col">Supply</th><th scope="col">On hand</th><th scope="col">Reorder at</th></tr></thead>
        <tbody>{page.rows.map(row => <tr key={row.id} data-picked={row.id === picked}>
          <th scope="row"><button type="button" onClick={() => inspect(row.id)}>{row.title}<ArrowUpRight size={15} aria-hidden /></button></th>
          {row.stock ? <><td data-late={row.stock.quantity === 0}>{row.stock.quantity} {row.stock.unit}</td>
            <td>{row.stock.minimum} {row.stock.unit}</td></> : <td colSpan={2}>{row.detail}</td>}
        </tr>)}</tbody>
      </table>}
    {page.pageCount > 1 && <TablePagination {...page} noun="supplies" onPageChange={page.setPage} />}
  </div>;
}
