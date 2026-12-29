"use client";

import { useState } from "react";
import { ArrowRight, Check, ChevronRight, CircleCheck, CircleMinus, CircleX, Clock3, ConciergeBell, Timer } from "lucide-react";
import { RequestRepair } from "@/components/maintenance/request-repair";
import { ServiceDrawing } from "./guest-request-gallery";
import { Modal } from "@/components/ui/Modal";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { filedLine, requestCode, type RequestBatch, type RequestBatchItem } from "@/lib/request-batches";
import { WithdrawRequestButton } from "./withdraw-request-button";

export type GuestRequestItem = RequestBatchItem & {
  version: number;
  repair?: unknown;
  stay?: string;
  stayName?: string;
  requestedCheckOut?: string;
};

const states = {
  pending: ["Awaiting review", Clock3, "wait"],
  ready: ["Approved", ConciergeBell, "active"],
  progress: ["In progress", Timer, "active"],
  done: ["Completed", CircleCheck, "done"],
  rejected: ["Declined", CircleX, "declined"],
  withdrawn: ["Withdrawn", CircleMinus, "muted"],
  cancelled: ["Cancelled", CircleMinus, "muted"],
  mixed: ["Closed", CircleCheck, "muted"],
} as const;

type State = keyof typeof states;

function stateOf(item: GuestRequestItem): State {
  if (item.approval_status === "withdrawn" || item.approval_status === "rejected") return item.approval_status;
  if (item.status === "cancelled") return "cancelled";
  if (item.status === "completed") return "done";
  if (item.approval_status !== "approved") return "pending";
  return item.status === "in_progress" ? "progress" : "ready";
}

function RequestState({ value }: { value: State }) {
  const [label, Icon, tone] = states[value];
  return <span className="gr-state" data-tone={tone}><Icon size={15} aria-hidden="true" />{label}</span>;
}

function Progress({ value }: { value: State }) {
  if (value === "mixed" || value === "withdrawn" || value === "cancelled" || value === "rejected") return null;
  const step = value === "done" ? 3 : value === "pending" ? 1 : 2;
  return <ol className="gr-progress" aria-label="Request progress">
    {["Sent", "Review", "Service", "Done"].map((label, i) => (
      <li key={label} data-complete={i < step || value === "done"} aria-current={i === step ? "step" : undefined}>
        <span>{(i < step || value === "done") && <Check size={14} aria-hidden="true" />}</span>
        {label}
      </li>
    ))}
  </ol>;
}

export function GuestRequestCard({ batch, featured, scoped }: {
  batch: RequestBatch<GuestRequestItem>;
  featured?: boolean;
  scoped?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const first = batch.items[0];
  const counted = batch.items.some(item => item.request_type === "extra_towels" || item.request_type === "extra_pillows");
  const lines = batch.items.map(item => ({ ...filedLine(item, counted), state: stateOf(item) }));
  const active = lines.filter(line => line.state !== "withdrawn");
  const visible = active.length ? active : lines;
  const live = visible.filter(line => ["pending", "ready", "progress"].includes(line.state));
  const shown = live.length ? live : visible;
  const stage = live.some(line => line.state === "pending") ? "pending"
    : live.some(line => line.state === "progress") ? "progress" : live.length ? "ready"
    : visible.every(line => line.state === visible[0].state) ? visible[0].state : "mixed";
  const kind = shown.length > 1 && shown.every(line => line.item.department === "housekeeping")
    ? "delivery" : shown[0].item.request_type || shown[0].title;
  const teams = [...new Set(shown.map(line => line.item.department.replaceAll("_", " ")))];
  const shared = lines[0].note && lines.every(line => line.note === lines[0].note) ? lines[0].note : "";
  const reasons = [...new Set(lines.flatMap(({ item, state }) => state === "rejected" && item.approval_note ? [item.approval_note] : []))];
  const label = (line: typeof lines[number]) => line.title + (line.quantity && line.quantity !== "1" ? " × " + line.quantity : "");
  const timestamp = <time dateTime={first.created_at}>{formatHotelDateTime(first.created_at)}</time>;

  return <>
    {featured ? <article className="gr-panel gr-feature">
      <div className="gr-spread">
        <RequestState value={stage} />
        {!scoped && first.stayName && <small>{first.stayName}</small>}
      </div>
      <div className="gr-feature-body">
        <ServiceDrawing kind={kind} />
        <div>
          <h2>{shown.slice(0, 2).map(({ item, title, quantity }) => <span key={item.id}>{title}
            {quantity && quantity !== "1" && <strong> × {quantity}</strong>}</span>)}</h2>
          {shown.length > 2 && <small>+ {shown.length - 2} more</small>}
          <small>{teams.length === 1 && <><span className="gr-team">{teams[0]}</span> · </>}{timestamp}</small>
        </div>
      </div>
      <Progress value={stage} />
      <button type="button" className="gr-link" onClick={() => setOpen(true)}>View request <ArrowRight size={16} aria-hidden="true" /></button>
    </article> : <button type="button" className="gr-row" onClick={() => setOpen(true)}>
      <ServiceDrawing kind={kind} />
      <span className="gr-row-copy">
        <b>{shown.slice(0, 2).map(label).join(" · ")}{shown.length > 2 && " +" + (shown.length - 2) + " more"}</b>
        <small>{!scoped && first.stayName && first.stayName + " · "}{timestamp}</small>
      </span>
      <RequestState value={stage} /><ChevronRight size={17} aria-hidden="true" />
    </button>}

    {open && <Modal isOpen title="Request details" onClose={() => setOpen(false)}
      className="guest-task-panel gr-detail" confirmDiscard={false}
      footer={<button className="btn btn-accent" type="button" onClick={() => setOpen(false)}>Done</button>}>
      <div className="gr-detail-body">
        <div className="gr-detail-meta">
          {first.stay && <b>{first.stay}</b>}
          <div className="gr-spread"><small>{requestCode(batch)}</small>{timestamp}</div>
        </div>
        <Progress value={stage} />
        <ul className="gr-lines">
          {lines.map(line => {
            const { item, state, note } = line;
            return <li key={item.id}>
              {item.department === "maintenance" ? <RequestRepair id={item.id} issue={item.request} repair={item.repair} />
                : <ServiceDrawing kind={item.request_type || line.title} />}
              <div className="gr-line-copy">
                <b>{label(line)}</b>
                <small className="gr-team">{item.department.replaceAll("_", " ")}</small>
                {item.requestedCheckOut && <small>Requested check-out · {formatStayDate(item.requestedCheckOut)}</small>}
                {!shared && note && <p>{note}</p>}
                {item.approved_at && item.approval_status === "approved" && <small>Approved {formatHotelDateTime(item.approved_at)}</small>}
                {state === "rejected" && reasons.length > 1 && item.approval_note && <p>{item.approval_note}</p>}
                {item.status === "open" && item.approval_status === "pending" &&
                  <WithdrawRequestButton id={item.id} version={item.version} service={label(line)} multiple={live.length > 1} />}
              </div>
              <RequestState value={state} />
            </li>;
          })}
        </ul>
        {shared && <div className="gr-note"><b>Your instructions</b><p>{shared}</p></div>}
        {reasons.length === 1 && <div className="gr-note gr-decline"><b>Front Desk</b><p>{reasons[0]}</p></div>}
      </div>
    </Modal>}
  </>;
}
