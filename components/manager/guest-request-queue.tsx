import { useState } from "react";
import { AlertTriangle, ChevronRight, Clock3, Search } from "lucide-react";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { Equipment } from "@/components/maintenance/equipment";
import { ServiceArt } from "@/components/shared/service-art";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import { display, type RequestLine, type Submission } from "@/lib/request-workspace";
import styles from "./staff-booking-dialog.module.css";

export function ServiceImage({ line }: { line: RequestLine }) {
  const { item } = line;
  if (item.department === "maintenance") {
    const key = item.repair && typeof item.repair === "object" && "equipment" in item.repair ? item.repair.equipment : null;
    return <Equipment issue={item.request} equipment={typeof key === "string" ? key : null} />;
  }
  return <ServiceArt kind={item.request_type || line.title} />;
}

export function SubmissionImage({ batch }: { batch: Submission }) {
  const open = batch.active.filter(line => line.open);
  const lines = open.length ? open : batch.active.length ? batch.active : batch.lines;
  if (lines.length > 1 && lines.every(line => line.item.department === "housekeeping")) return <ServiceArt kind="delivery" />;
  return <ServiceImage line={lines.find(line => line.item.priority === batch.priority) ?? lines[0]} />;
}

export function workLabel(batch: Submission) {
  if (batch.approval === "unknown") return "Approval unavailable";
  if (batch.approval === "withdrawn") return "Withdrawn";
  if (batch.approval === "rejected") return "Declined";
  if (batch.fulfilled) return "Fulfilled";
  if (batch.queue === "done") return "Closed";
  if (batch.pending.length) return "To review";
  return batch.working ? "In progress" : "Ready";
}

export function RequestRow({ batch, active, choose }: { batch: Submission; active?: boolean; choose: (key: string) => void }) {
  const priority = batch.highPriority && display(batch.priority) + " priority";
  const alert = priority || (batch.escalated ? "Escalated" : batch.overdue ? "Overdue" : batch.blocked ? "Out of stock" : "");
  const urgent = batch.overdue || batch.priority === "urgent" || batch.priority === "critical" || batch.blocked;
  return <button className="rq-row" type="button" onClick={() => choose(batch.key)} aria-current={active}>
    <span className="rq-thumb"><SubmissionImage batch={batch} /></span>
    <span className="rq-info">
      <span className="rq-row-top"><strong>{batch.room}</strong>
        {alert ? <span data-tone={urgent ? "out" : "low"} className="rq-badge"><AlertTriangle size={13} />{alert}</span>
          : <time dateTime={batch.items[0].created_at}>{batch.age}</time>}
      </span>
      <span className="rq-text">{batch.preview}</span>
      <small>{[batch.guest, workLabel(batch), alert && batch.age].filter(Boolean).join(" · ")}</small>
    </span>
    <ChevronRight className="rq-go" size={16} />
  </button>;
}

export function RequestQueue({ rows, current, onClose, choose }: {
  rows: Submission[];
  current?: Submission;
  onClose: () => void;
  choose: (key: string) => void;
}) {
  const [query, search] = useState("");
  const [page, turn] = useState(() => Math.floor(Math.max(0, rows.findIndex(r => r.key === current?.key)) / 8) + 1);
  const matching = rows.filter(r => r.search.includes(query.trim().toLowerCase()));
  const portion = paginateTableRows(matching, page, 8);
  return <DeskSheet busy={false} className={styles.dialog + " " + styles.editor + " rq-sheet"} title="Request queue"
    onClose={onClose} confirmDiscard={false}
    footer={<div className={styles.footer}>
      {portion.pageCount > 1 && <TablePagination {...portion} noun="submissions" onPageChange={turn} />}
      <button type="button" className={styles.back} onClick={onClose}>Close</button>
    </div>}>
    <div className={styles.form + " rq-picker"}>
      <label className={styles.field}><span><Search size={16} /> Search this queue</span>
        <input type="search" value={query} placeholder="Room, service or code" onChange={e => { search(e.target.value); turn(1); }} />
      </label>
      <div className="rq-window" key={portion.page}>
        {portion.rows.map(batch => <RequestRow key={batch.key} batch={batch} active={batch.key === current?.key} choose={choose} />)}
        {!matching.length && <p className="rq-empty" role="status"><Clock3 size={18} />No matching requests</p>}
      </div>
    </div>
  </DeskSheet>;
}
