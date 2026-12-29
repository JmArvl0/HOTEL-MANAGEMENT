import { useRef, useState } from "react";
import { Activity, ArrowRight, ChevronLeft, ChevronRight, Fingerprint, KeyRound, LockKeyhole,
  Settings2, ShieldAlert, UsersRound } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { TablePagination } from "@/components/ui/table-pagination";
import { Modal } from "@/components/ui/Modal";
import { ModalRows } from "@/components/ui/modal-parts";
import { activityLabel, eventTitle, type ActivityData, type ActivityItem, type ActivityRole } from "@/lib/activity";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import type { ActivityLayout } from "./activity-period";

const icons = { Authentication: Fingerprint, Recovery: KeyRound, Access: UsersRound, Configuration: Settings2, Operations: Activity };

function Evidence({ row }: { row: ActivityItem }) {
  return <>
    <dl className="ha-who">
      <div><dt>{row.failure ? "Account used" : "Recorded by"}</dt><dd>{row.actor}</dd></div>
      <div><dt>About</dt><dd>{activityLabel(row.entity)} {row.record}</dd></div>
    </dl>
    {row.failure && <div className="ha-note ha-failure">
      <strong><ShieldAlert size={16} />Failed attempt</strong>
      <p>This sign-in did not go through. The record cannot identify who tried.</p>
    </div>}
    {row.changes.length > 0 && <div className="ha-diff" role="table" aria-label="Recorded changes">
      <div role="row" className="ha-sr">{["Field", "Before", "After"].map(text => <span key={text} role="columnheader">{text}</span>)}</div>
      {row.changes.map(item => <div role="row" key={item.field}>
        <span role="rowheader">{item.field}</span>
        <span role="cell">{item.before}</span>
        <ArrowRight size={16} aria-hidden />
        <strong role="cell">{item.after}</strong>
      </div>)}
    </div>}
    {!row.failure && !row.changes.length && <p className="ha-note">No comparable fields recorded.</p>}
    {row.reason && <div className="ha-reason"><small>Recorded reason</small><p>{row.reason}</p></div>}
  </>;
}

function EventReader({ row, zone, open }: { row: ActivityItem; zone: string; open: () => void }) {
  return <article className="ha-reader" aria-label="Selected event">
    <header className="ha-row">
      <span className="ha-tag">{row.category}</span>
      <time dateTime={row.time}>{formatHotelDateTime(row.time, zone)}</time>
    </header>
    <h2>{eventTitle(row.action)}</h2>
    <Evidence row={row} />
    <footer className="ha-row">
      <small><LockKeyhole size={14} />Read only</small>
      <button className="si-button ha-view" onClick={open}>View event details<ChevronRight size={15} /></button>
    </footer>
  </article>;
}

export function ActivityRecords({ data, navigate, initial, busy, role, layout }: {
  data: ActivityData; navigate: (page: number, last?: boolean) => void; initial: "first" | "last";
  busy: boolean; role: ActivityRole; layout: ActivityLayout;
}) {
  const { rows, page, total, start, zone } = data;
  const inspector = useRef<HTMLDivElement>(null);
  const [selected, select] = useState<string>();
  const [expanded, expand] = useState(false);
  const [open, setOpen] = useState(false);
  const position = rows.findIndex(row => row.id === selected);
  const index = position < 0 ? (initial === "last" ? rows.length - 1 : 0) : position;
  const current = rows[index];
  const clock = new Intl.DateTimeFormat("en-PH", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  const day = new Intl.DateTimeFormat("en-PH", { timeZone: zone, month: "short", day: "numeric" });
  const timeline = layout === "timeline";
  function changePage(next: number, last = false) {
    select(undefined);
    expand(false);
    navigate(next, last);
  }
  function jump(step: number) {
    const next = rows[index + step];
    if (next) select(next.id);
    else changePage(page + step, step < 0);
  }
  function choose(i: number) {
    select(rows[i].id);
    if (timeline) expand(i !== index || !expanded);
    else if (inspector.current && getComputedStyle(inspector.current).display === "none") setOpen(true);
  }
  return <div className={timeline ? "ha-stream" : "ha-desk"}>
    <section className="si-box ha-list" aria-label="Event list">
      {rows.map((item, i) => {
        const Icon = item.failure ? ShieldAlert : icons[item.category];
        const active = i === index && (!timeline || expanded);
        return <div key={item.id} className="ha-item">
          {timeline && rows[i - 1]?.date !== item.date && <h3 className="ha-day">{formatStayDate(item.date)}</h3>}
          <button className="ha-event" aria-current={timeline ? undefined : active} aria-expanded={timeline ? active : undefined}
            onClick={() => choose(i)}>
            <span className="ha-symbol" data-failed={item.failure}><Icon size={17} /></span>
            <strong>{eventTitle(item.action)}</strong>
            <span className="ha-actor">{item.actor}</span>
            <time dateTime={item.time}>{!timeline && <span>{day.format(Date.parse(item.time))} · </span>}{clock.format(Date.parse(item.time))}</time>
            {timeline && <ChevronRight className="ha-chevron" size={16} />}
          </button>
          {timeline && active && <EventReader row={item} zone={zone} open={() => setOpen(true)} />}
        </div>;
      })}
      <TablePagination {...data} noun={total === 1 ? "event" : "events"} onPageChange={changePage} />
    </section>
    {!timeline && <div className="si-box ha-inspector" ref={inspector}>
      <EventReader row={current} zone={zone} open={() => setOpen(true)} />
    </div>}
    {open && <Modal isOpen title={eventTitle(current.action)} className="ha-event-modal"
      description={formatHotelDateTime(current.time, zone) + " · " + zone + " · " + current.category}
      onClose={() => setOpen(false)} footer={<>
        <nav className="ha-nav" aria-label="Browse events">
          <button aria-label="Previous event" disabled={busy || start + index === 1} onClick={() => jump(-1)}><ChevronLeft size={17} /></button>
          <HavenSelect ariaLabel="Jump to event" disabled={busy} value={current.id} options={rows.map((row, i) => ({
            value: row.id, label: (start + i) + " of " + total,
          }))} onChange={select} />
          <button aria-label="Next event" disabled={busy || start + index === total} onClick={() => jump(1)}><ChevronRight size={17} /></button>
        </nav>
        <button type="button" className="btn btn-accent" onClick={() => setOpen(false)}>Done</button>
      </>}>
      <div className="ha-evidence" key={current.id} aria-busy={busy}>
        <Evidence row={current} />
        <details className="modal-more"><summary>Technical details</summary>
          <ModalRows rows={[
            ["Event", "#" + current.id], ["Action", current.action], ["Type", current.entity], ["Record ID", current.record || "Not displayed"],
            ["Saved at", current.time], role === "owner" && current.address && ["IP address", current.address],
          ]} />
          <p>Names follow the current staff directory. History is read only.</p>
        </details>
      </div>
    </Modal>}
  </div>;
}
