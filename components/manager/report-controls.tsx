import { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { shiftDate } from "@/lib/analytics/types";
import { dateLabel, generated, period, scope, type Filters, type Snapshot } from "./report-display";
import { downloadReport } from "./report-export";
import "./staff-task-dialog.css";

type Props = { data: Snapshot; applied: Filters; close: () => void };

export function ReportFilters({ data, applied, close, apply }: Props & { apply: (next: Filters) => void }) {
  const [draft, setDraft] = useState(applied);
  const id = useId();
  const last = shiftDate(data.calendarToday, -1);
  const valid = draft.from && draft.through && draft.from <= draft.through && draft.through <= last
    && draft.through <= shiftDate(draft.from, 89);
  function field(key: "roomType" | "source", title: string, choices: string[], all: string) {
    return <label>{title}
      <select value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })}>
        <option value="">{all}</option>
        {[...new Set([...choices, draft[key]])].filter(Boolean).map(item => <option key={item}>{item}</option>)}
      </select>
    </label>;
  }
  return <Modal isOpen title="Report filters" description={"Applied · " + period(applied) + " · " + scope(applied)}
    onClose={close} className="staff-task-dialog hr-dialog"
    footer={<div className="staff-task-actions">
      <button className="btn btn-secondary" onClick={close}>Cancel</button>
      <button className="btn btn-primary" form={id} disabled={!valid}>Apply filters</button>
    </div>}>
    <form id={id} className="staff-task-form" onSubmit={event => { event.preventDefault(); if (valid) apply(draft); }}>
      <strong>Hotel-wide period</strong>
      <div className="hr-pair">{(["from", "through"] as const).map(key => <label key={key}>{key === "from" ? "From" : "Through"}
        <input type="date" required data-today={data.calendarToday} max={last} value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
      </label>)}</div>
      <small role={valid ? undefined : "alert"}>Choose 1–90 completed days through {dateLabel(last)}, inclusive.</small>
      <strong>Bookings &amp; rooms only</strong>
      {field("roomType", "Room type", data.choices.types, "All room types")}
      {field("source", "Booking source", data.choices.sources, "All booking sources")}
      <button type="button" className="btn btn-secondary" disabled={!draft.roomType && !draft.source}
        onClick={() => setDraft({ ...draft, roomType: "", source: "" })}>Clear booking filters</button>
    </form>
  </Modal>;
}

export function ReportExport({ data, applied, close }: Props) {
  return <Modal isOpen title="Export report" className="staff-task-dialog hr-dialog" onClose={close}
    description={period(data.range) + " vs " + period(data.previous)}
    footer={<div className="staff-task-actions">
      <button className="btn btn-secondary" onClick={() => { close(); requestAnimationFrame(() => window.print()); }}>Print / Save PDF</button>
      <button className="btn btn-primary" onClick={() => { downloadReport(data, applied); close(); }}>Download CSV</button>
    </div>}>
    <div className="staff-task-form">
      <strong>Hotel performance and daily figures</strong>
      <p>Includes both periods, service, repeat maintenance and forecast accuracy. CSV contains the underlying figures. Print includes the selected chart.</p>
      <p>Bookings &amp; rooms only · {scope(applied)}</p>
      <small>Night audits {data.current.closedDays}/{data.current.expected} · Previous {data.prior.closedDays}/{data.prior.expected}</small>
      <small>Generated {generated(data)}</small>
    </div>
  </Modal>;
}
