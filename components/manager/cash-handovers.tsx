"use client";

import { useEffect, useState } from "react";
import { CheckCheck, ClipboardList, Clock3, MessageSquareText } from "lucide-react";
import { cashDate } from "@/lib/cash-shift-display";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { relativeTime } from "@/lib/notification-display";
import type { OperationalStaff, ShiftHandover } from "@/lib/operations";
import { InboxEntry, StaffInbox } from "./staff-inbox";
import { ModuleSummaryCards } from "./module-summary-cards";

type Feed = { staff: OperationalStaff[]; handovers: ShiftHandover[] };
type Props = {
  actorId: string;
  activeId?: unknown;
  now: number;
  preview: boolean;
  onOpen: (id?: string) => void;
};
function state(row: ShiftHandover) {
  return row.resolved_at ? "Resolved" : row.acknowledged_at ? "Acknowledged" : "Needs acknowledgement";
}
const reference = (row: ShiftHandover) => "Shift #" + row.source_id.slice(0, 8);

export function CashHandovers({ actorId, activeId, now, preview, onOpen }: Props) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState("open");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic("/api/staff/handovers", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (!response.ok || !Array.isArray(body.data?.handovers) || !Array.isArray(body.data?.staff)) {
          throw new Error(body.error || "Unable to load cash handovers.");
        }
        if (!controller.signal.aborted) setFeed(body.data);
      } catch (cause) {
        if (!controller.signal.aborted) setError(userMessage(cause, "Unable to load handovers."));
      }
    }
    void load();
    return () => controller.abort();
  }, [retry]);

  if (error) return <div className="cash-notice" role="alert">
    Cash follow-up could not be confirmed. {error}
    <button className="si-button" onClick={() => { setError(""); setRetry(n => n + 1); }}>Retry handovers</button>
  </div>;
  if (!feed) return <p className="cash-muted" role="status">Loading authorized handovers…</p>;

  const priority = (row: ShiftHandover) => Number(row.source_id === activeId)
    + 2 * Number(!row.acknowledged_at && row.follow_up_user_id === actorId);
  const cash = feed.handovers.filter(row => row.source_type === "cash_shift");
  const open = cash.filter(row => !row.resolved_at).sort((a, b) => priority(b) - priority(a));
  const waiting = open.filter(row => !row.acknowledged_at);
  const mine = waiting.filter(row => row.follow_up_user_id === actorId).length;
  const featured = open[0];
  const name = (id: string) => feed.staff.find(person => person.id === id)?.name ?? "Name unavailable";
  const clear = "No unresolved cash follow-up appears in the latest 100 authorized handovers.";
  if (preview) return <div className="cash-preview si-box">
    <MessageSquareText size={18} aria-hidden="true" />
    {featured ? <><div>
      <strong>{mine ? `${mine} cash handover${mine === 1 ? " awaits" : "s await"} your acknowledgement` : `${open.length} unresolved · ${state(featured)}`}</strong>
      <p>{featured.summary}</p>
    </div><button className="si-link" onClick={() => onOpen(featured.id)}>View follow-up</button></>
      : <span>{clear}</span>}
  </div>;

  const groups = {
    open, waiting,
    acknowledged: open.filter(row => row.acknowledged_at),
    resolved: cash.filter(row => row.resolved_at),
  };
  const rows = groups[filter as keyof typeof groups];
  return <section aria-label="Shift follow-up" className="cash-stack">
    <ModuleSummaryCards layout="workload" ariaLabel="Cash handover filters" activeQueue={filter} onSelect={setFilter} cards={[
      { label: "Unresolved", value: open.length, hint: "All open follow-ups", queue: "open", icon: ClipboardList, tone: "active" },
      { label: "Needs acknowledgement", value: waiting.length, hint: mine + " assigned to you", queue: "waiting", icon: Clock3, tone: "attention" },
      { label: "Acknowledged", value: groups.acknowledged.length, hint: "Still unresolved", queue: "acknowledged", icon: MessageSquareText, tone: "today" },
      { label: "Resolved", value: groups.resolved.length, hint: "Completed follow-ups", queue: "resolved", icon: CheckCheck, tone: "done" },
    ]} />
    <div className="cash-spread">
      <span className="cash-muted">Cash records in the latest 100 authorized handovers. Follow-up does not change drawer custody.</span>
      <button className="si-link" onClick={() => onOpen()}>Open handover log</button>
    </div>
    {!rows.length ? <p className="si-box cash-empty">{filter === "open" ? clear : "No cash handovers match this filter."}</p> :
      <StaffInbox rows={rows} name="handover" noun="handovers" title="Cash handovers" icon={ClipboardList}
        hint={rows.length + " shown"} label={row => reference(row) + " · " + row.summary}
        renderEntry={(row, selected, select) => <InboxEntry selected={selected} onSelect={select}
          icon={<MessageSquareText aria-hidden="true" />} title={reference(row)}
          subtitle={<span className="cash-truncate">{row.summary}</span>}
          status={<small>{relativeTime(row.submitted_at, new Date(now))}</small>} />}>
        {row => <article className="si-box si-body">
          <div className="si-record">
            <h2 tabIndex={-1}>{reference(row)}</h2>
            <span className="cash-tag" data-tone={row.resolved_at ? "good" : row.acknowledged_at ? "info" : "warn"}>{state(row)}</span>
          </div>
          <p className="cash-summary">{row.summary}</p>
          <dl className="cash-facts">
            <div><dt>Assigned to</dt><dd>{name(row.follow_up_user_id)}{row.follow_up_user_id === actorId && " (you)"}</dd></div>
            <div><dt>Submitted by</dt><dd>{name(row.submitted_by)}</dd></div>
            <div><dt>Submitted</dt><dd>{cashDate(row.submitted_at)}</dd></div>
            {row.acknowledged_at && <div><dt>Acknowledged</dt><dd>{cashDate(row.acknowledged_at)}</dd></div>}
            {row.resolved_at && <div><dt>Resolved</dt><dd>{cashDate(row.resolved_at)}</dd></div>}
          </dl>
          {row.resolution && <p className="cash-summary">{row.resolution}</p>}
          <div className="si-actions"><button className="si-button primary" onClick={() => onOpen(row.id)}>
            {row.resolved_at ? "View resolution" : row.follow_up_user_id === actorId && !row.acknowledged_at ? "Review in handover log" : "View follow-up"}
          </button></div>
        </article>}
      </StaffInbox>}
  </section>;
}
