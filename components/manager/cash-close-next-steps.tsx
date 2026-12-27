"use client";

import { useEffect, useId, useState } from "react";
import { ArrowUpRight, ChevronRight, FileText, Plus, RefreshCw } from "lucide-react";
import type { CashRecord } from "@/lib/cash-shift-display";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatStayDate } from "@/lib/format";
import type { Role } from "@/lib/types";
import "./cash-handovers.css";

type FollowUp = {
  handovers: { id: string; summary: string }[];
  reportDate: string;
  report: { status: string } | null;
  includesClose: boolean | null;
};
type Props = {
  shift: CashRecord;
  role: Role;
  compact?: boolean;
  onCreateHandover: (shift: CashRecord) => void;
  onOpenHandovers: (id?: string) => void;
  onOpenReport: (date: string) => void;
};

export default function CashCloseNextSteps(props: Props) {
  // A different drawer or role must never inherit the previous report link.
  return <NextSteps key={`${props.role}:${props.shift.id}:${props.shift.status}`} {...props} />;
}

function NextSteps({ shift, role, compact, onCreateHandover, onOpenHandovers, onOpenReport }: Props) {
  const reportDescription = useId();
  const [data, setData] = useState<FollowUp | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic("/api/accounting/cash-shifts/" + shift.id + "/follow-up", {
          cache: "no-store", signal: controller.signal,
        });
        const body = await readResponse(response);
        const result = body.data;
        if (!response.ok || !Array.isArray(result?.handovers) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(result.reportDate) || !Number.isFinite(Date.parse(result.reportDate)) ||
          (role === "front_desk" && result.report !== null && !result.report?.status?.trim())) {
          throw new Error("Incomplete follow-up");
        }
        if (!controller.signal.aborted) setData(result);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [shift.id, role, retry]);

  function refresh() {
    setData(null);
    setError(false);
    setRetry(n => n + 1);
  }

  if (error) return <div role="alert" className="cash-hd-system">
    <span>{compact ? "Daily report status unavailable." : "Next-step status unavailable. Check again before marking follow-up complete."}</span>
    <button type="button" className="cash-text-action" onClick={refresh}>Retry {compact ? "report" : "next steps"}</button>
  </div>;
  if (!data) return <div className="cash-hd-system" role="status">{compact ? "Checking daily report…" : "Checking follow-up…"}</div>;

  const date = formatStayDate(data.reportDate);
  const status = data.report ? data.report.status.replaceAll("_", " ") : "Not submitted";
  const warning = !data.report || data.includesClose === true ? null : data.includesClose === false
    ? "This drawer closed after the saved report. Review it with the Manager."
    : "The saved report time is unknown. Check whether it includes this close.";

  const report = role === "front_desk" ? <button type="button" className="cash-hd-row" aria-label="Open daily report" aria-describedby={reportDescription}
    onClick={() => onOpenReport(data.reportDate)}>
    <span className="cash-hd-icon"><FileText size={18} aria-hidden="true" /></span>
    <span><strong>Daily report</strong>
      <span id={reportDescription}><small>{date} · <span className="cash-hd-status">{status}</span></small>
        {warning && <small className="cash-hd-warning">{warning}</small>}
      </span>
    </span>
    <ChevronRight size={16} aria-hidden="true" />
  </button> : <p>Front Desk submits the daily report for {date}.</p>;

  if (compact) return report;

  const count = data.handovers.length;
  return <section aria-label="Drawer closed next steps" className="cash-hd-steps">
    <header>
      <h3>Shift follow-up</h3>
      <button type="button" className="cash-text-action" onClick={refresh} aria-label="Refresh next steps">
        <RefreshCw aria-hidden="true" size={15} />Refresh
      </button>
    </header>
    <p>{count ? `${count} unresolved handover${count === 1 ? "" : "s"} for this drawer in your department.` :
      "No unresolved handover for this drawer in your department."}</p>
    {count > 0 && <ul>{data.handovers.map(row => <li key={row.id}>
      <button type="button" className="cash-text-action" onClick={() => onOpenHandovers(row.id)}>
        {row.summary}<ArrowUpRight size={16} aria-hidden="true" />
      </button>
    </li>)}</ul>}
    <div className="cash-hd-links">
      {role === "front_desk" && <button type="button" className="cash-button" onClick={() => onCreateHandover(shift)}>
        <Plus size={16} aria-hidden="true" />Add a concern
      </button>}
      <button type="button" className="cash-text-action" onClick={() => onOpenHandovers()}>
        View handovers<ArrowUpRight size={16} aria-hidden="true" />
      </button>
    </div>
    {report}
  </section>;
}
