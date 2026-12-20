import { memo } from "react";
import { AlarmClock, CheckCheck, ClipboardList, Headphones } from "lucide-react";
import { waitDuration, queueCounts, type Submission } from "@/lib/request-workspace";
import { ModuleSummaryCards } from "./module-summary-cards";

function hints(...parts: (string | false)[]) {
  return parts.filter(Boolean).join(" · ");
}

// Count submissions across the role's entire feed, independent of the search results.
export const RequestSummary = memo(function RequestSummary({ rows, departmental, updatedAt }: {
  rows: Submission[];
  departmental: boolean;
  updatedAt: number | null;
}) {
  const totals = queueCounts(rows);
  let oldest = Infinity;
  let urgent = 0, reviewLate = 0, overdue = 0, escalated = 0, blocked = 0;
  let working = 0, ready = 0, fulfilled = 0, declined = 0, withdrawn = 0;
  for (const row of rows) {
    if (row.queue === "review") {
      for (const line of row.pending) {
        const stamp = Date.parse(line.item.created_at);
        if (stamp < oldest) oldest = stamp;
      }
      if (row.highPriority) urgent++;
      if (row.overdue) reviewLate++;
    } else if (row.queue === "service") {
      if (row.overdue) overdue++;
      if (row.escalated) escalated++;
      if (row.blocked) blocked++;
      if (row.working) working++;
      else if (!row.blocked) ready++;
    } else if (row.fulfilled) fulfilled++;
    else if (row.approval === "rejected") declined++;
    else if (row.approval === "withdrawn") withdrawn++;
  }

  const review = hints(
    urgent > 0 && `${urgent} high priority`,
    reviewLate > 0 && `${reviewLate} overdue`,
    Number.isFinite(oldest) && updatedAt !== null && "Oldest wait " + (waitDuration(oldest, updatedAt) || "<1 min"),
  );
  const service = hints(
    !departmental && blocked > 0 && `${blocked} awaiting stock`,
    escalated > 0 && `${escalated} escalated`,
  );
  const closed = hints(
    fulfilled > 0 && `${fulfilled} fulfilled`,
    declined > 0 && `${declined} declined`,
    withdrawn > 0 && `${withdrawn} withdrawn`,
  );
  return <ModuleSummaryCards layout="workload" ariaLabel="Guest requests summary" cards={[
    departmental
      ? { label: "Ready to start", value: updatedAt ? ready : "—", tone: "attention", icon: ClipboardList,
        hint: updatedAt ? (blocked ? `${blocked} awaiting stock` : "Assigned to your team") : undefined }
      : { label: "Needs review", value: updatedAt ? totals.review : "—", tone: "attention", icon: AlarmClock,
        hint: updatedAt ? review || (totals.review ? "Check review status" : "Nothing waiting") : undefined },
    { label: departmental ? "In progress" : "In service", value: updatedAt ? (departmental ? working : totals.service) : "—",
      icon: Headphones, tone: "active",
      extra: updatedAt !== null && <small>
        {overdue > 0 && <strong data-tone="out">{overdue} overdue</strong>}
        {overdue > 0 && service && " · "}{service}
        {!overdue && !service && (totals.service ? "No delays flagged" : "No active requests")}
      </small> },
    { label: "Resolved", value: updatedAt ? totals.done : "—", icon: CheckCheck, tone: "done",
      hint: updatedAt ? closed || (totals.done ? "Closed submissions" : "No closed requests") : undefined },
  ]} />;
});
