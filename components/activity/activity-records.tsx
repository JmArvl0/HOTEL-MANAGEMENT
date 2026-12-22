import { useState } from "react";
import { Activity, ChevronLeft, ChevronRight, Fingerprint, KeyRound, ListFilter, Settings2, UserRoundCog } from "lucide-react";
import { InboxEntry, InboxHeader } from "@/components/manager/staff-inbox";
import { HavenSelect } from "@/components/ui/haven-select";
import { TablePagination } from "@/components/ui/table-pagination";
import { Modal } from "@/components/ui/Modal";
import { activityLabel, eventTitle, type ActivityData, type ActivityItem } from "@/lib/activity";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import "@/components/manager/staff-task-dialog.css";

const icons = { Authentication: Fingerprint, Recovery: KeyRound, Access: UserRoundCog, Configuration: Settings2, Operations: Activity };
const eventName = (row: ActivityItem) => eventTitle(row.action);

function EventReader({ row, zone }: { row: ActivityItem; zone: string }) {
  const [open, setOpen] = useState(false);
  const stamp = formatHotelDateTime(row.time, zone);
  return <article className="si-box si-body ha-reader" aria-label="Selected event">
    <header className="si-record">
      <div><small>{row.category} · {stamp}</small><h2>{eventName(row)}</h2></div>
      <span className="ha-tag" data-failure={row.failure}>{row.failure ? "Failed attempt" : "Event #" + row.id}</span>
    </header>
    <dl className="si-facts">
      <div><dt>Actor</dt><dd>{row.actor}</dd></div>
      <div><dt>Entity</dt><dd>{activityLabel(row.entity)}</dd></div>
      <div><dt>Record</dt><dd>{row.record || "Not displayed"}</dd></div>
    </dl>
    {row.changes.length ? <div className="ha-diff" role="table" aria-label="Recorded changes">
      <div role="row">{["Field", "Before", "After"].map(text => <span key={text} role="columnheader">{text}</span>)}</div>
      {row.changes.map(item => <div role="row" key={item.field}>
        <strong role="rowheader">{item.field}</strong>
        <span role="cell"><small>Before</small>{item.before}</span>
        <span role="cell"><small>After</small>{item.after}</span>
      </div>)}
    </div> : <div className="ha-note">
      <strong>{row.failure ? "Unsuccessful authentication" : "Event recorded"}</strong>
      <p>{row.failure ? "This attempt did not complete sign-in. It does not establish who made the attempt."
        : "No comparable fields are available for this event."}</p>
    </div>}
    {row.reason && <div className="ha-reason"><small>Recorded reason</small><p>{row.reason}</p></div>}
    <footer className="ha-row"><small>Read only · {zone}</small>
      <button className="si-button" onClick={() => setOpen(true)}>View event details</button>
    </footer>
    {open && <Modal isOpen className="staff-task-dialog ha-dialog" title="Event details" description={eventName(row)}
      onClose={() => setOpen(false)} footer={<div className="staff-task-actions">
        <button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button></div>}>
      <dl>{[["Audit ID", row.id], ["Time", stamp + " · " + zone], ["Recorded timestamp", row.time],
        ["Actor", row.actor], ["Action", row.action], ["Entity", row.entity], ["Record ID", row.record || "Not displayed"],
        ...(row.address ? [["IP address", row.address]] : [])].map(([key, value]) =>
        <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      <p>Read-only history. Only displayable fields are included. Actor names reflect the current directory.</p>
    </Modal>}
  </article>;
}

export function ActivityRecords({ data, navigate, initial, busy }: {
  data: ActivityData; navigate: (page: number, last?: boolean) => void; initial: "first" | "last"; busy: boolean;
}) {
  const { rows, page, total, start, end, zone } = data;
  const [selected, select] = useState(initial === "last" ? rows.length - 1 : 0);
  const index = Math.min(selected, rows.length - 1);
  const current = rows[index];
  const time = new Intl.DateTimeFormat("en-PH", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  const jump = (step: number) => {
    const i = index + step;
    if (rows[i]) select(i);
    else navigate(page + step, step < 0);
  };
  return <div className="si-split">
    <section className="si-box si-list" aria-label="Event list">
      <InboxHeader icon={ListFilter} title="Event history" hint="Newest first" />
      <div className="si-entries">
        {rows.map((item, i) => {
          const Icon = icons[item.category];
          return <div key={item.id}>
            {rows[i - 1]?.date !== item.date && <h3 className="ha-day">{formatStayDate(item.date)}</h3>}
            <InboxEntry icon={<Icon aria-hidden="true" />} title={eventName(item)}
              subtitle={item.actor + " · " + activityLabel(item.entity)} status={<time dateTime={item.time}>{time.format(Date.parse(item.time))}</time>}
              selected={i === index} onSelect={() => select(i)} />
          </div>;
        })}
      </div>
      <TablePagination {...data} noun={total === 1 ? "event" : "events"} onPageChange={navigate} />
    </section>
    <div className="si-reading">
      <nav className="si-focus" aria-label="Browse events">
        <button aria-label="Previous event" disabled={busy || start + index === 1} onClick={() => jump(-1)}><ChevronLeft size={17} /></button>
        <HavenSelect ariaLabel="Jump to event" options={rows.map((row, i) => ({
          value: row.id, label: (start + i) + " of " + total + " · " + eventName(row),
        }))} value={current.id} onChange={id => select(rows.findIndex(row => row.id === id))} />
        <button aria-label="Next event" disabled={busy || start + index === total} onClick={() => jump(1)}><ChevronRight size={17} /></button>
      </nav>
      <EventReader key={current.id} row={current} zone={zone} />
      {index + 1 < rows.length || end < total ? <button className="si-next" disabled={busy} onClick={() => jump(1)}>
        <span>Up next</span><strong>{rows[index + 1] ? eventName(rows[index + 1]) : "Next page"}</strong><ChevronRight size={16} />
      </button> : null}
    </div>
  </div>;
}
