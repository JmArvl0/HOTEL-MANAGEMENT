"use client";

import { useState } from "react";
import { ChevronRight, LockKeyhole, Moon } from "lucide-react";
import { DownloadMenu } from "@/components/ui/download-menu";
import { Modal } from "@/components/ui/Modal";
import { cashMoney, cashNumber } from "@/lib/cash-shift-display";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { FinanceExportFormat } from "@/lib/finance-export";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import type { NightAudit } from "@/lib/hotel-operations";
import { saveBlob } from "@/lib/receipt-image";
import { Totals } from "./night-audit-details";

const formats = [
  { value: "json", label: "Finance handoff (JSON)" },
  { value: "csv", label: "CSV file" },
  { value: "xlsx", label: "Excel workbook" },
  { value: "pdf", label: "PDF summary" },
] satisfies { value: FinanceExportFormat; label: string }[];

function CloseDownload({ date }: { date: string }) {
  async function download(format: FinanceExportFormat) {
    const params = new URLSearchParams({ date, format });
    const response = await fetchPublic(`/api/accounting/exports?${params}`, { cache: "no-store" });
    if (!response.ok) {
      const body = await readResponse(response).catch(() => null);
      throw new Error(body?.error || "The file could not be prepared. Select a format to retry.");
    }
    const filename = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1];
    saveBlob(await response.blob(), filename ?? `HAVEN-close-${date}.${format}`);
  }
  return <DownloadMenu label={`Download closed day ${date}`} actions={formats.map(format => ({
    ...format, run: () => download(format.value), successMessage: `${format.label} download started.`,
  }))}/>;
}

type SavedDay = NightAudit["recentCloses"][number];

export function ReceiptsChart({ data, selected, select }: {
  data: NightAudit; selected?: SavedDay; select: (date: string) => void;
}) {
  const days = (data.recentCloses ?? []).slice(0, 6).reverse()
    .map(day => ({ date: day.business_date, net: cashNumber(day.snapshot.netReceipts) }));
  days.push({ date: data.businessDate, net: cashNumber(data.metrics?.netReceipts) });
  const current = selected?.business_date ?? data.businessDate;
  // Both refunds and collections are real postings. Keep a common zero line,
  // including when every day is negative or there were no collections.
  const values = days.map(day => day.net ?? 0);
  const top = Math.max(...values, 0), low = Math.min(...values, 0);
  const range = top - low || 1;
  const zero = (-low / range) * 100;
  return <>
    <div className="na-between">
      <h3>Net receipts</h3>
      <span className="na-status">{selected ? <LockKeyhole size={15} aria-hidden/> : <Moon size={15} aria-hidden/>}
        {formatStayDate(current)} · {selected ? "Closed" : "Open"}
      </span>
    </div>
    <strong aria-live="polite" aria-atomic="true" className="na-number">
      {cashMoney((selected?.snapshot ?? data.metrics)?.netReceipts)}
    </strong>
    {days.length === 1 ? <p className="na-sub">No saved closes yet.</p> :
      <div className="na-chart" role="group" aria-label="Net receipts by operating day">
        {days.map(({date, net}, index) => {
          const open = date === data.businessDate;
          const label = formatStayDate(date) + (open ? " · Open" : " · Closed") + " · " + cashMoney(net);
          const negative = net !== null && net < 0;
          return <button type="button" key={date} title={label} aria-label={label} aria-pressed={date === current}
            onClick={() => select(date)}
            onKeyDown={event => {
              const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 :
                event.key === "Home" ? 0 : event.key === "End" ? days.length - 1 : -1;
              if (!days[next]) return;
              event.preventDefault();
              select(days[next].date);
              event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
            }}>
            <span aria-hidden="true">
              <i className="na-baseline" style={{bottom: zero + "%"}}/>
              {net !== null && <i className="na-bar" data-negative={negative}
                style={{height: Math.abs(net) / range * 100 + "%", bottom: (Math.min(0, net) - low) / range * 100 + "%"}}/>}
            </span>
            <b>{open ? "Open" : date.slice(-2)}</b>
          </button>;
        })}
      </div>}
  </>;
}

export default function FinanceCloseHistory({ closes, allowExport, initialDate = "", dismiss }: {
  closes: SavedDay[]; allowExport: boolean; initialDate?: string; dismiss: () => void;
}) {
  const [date, select] = useState(initialDate);
  const selected = closes.find(day => day.business_date === date);
  const back = () => select("");
  const fromList = selected && !initialDate;
  return <Modal isOpen key={date} className="staff-task-dialog na-dialog"
    title={selected ? "Saved close" : "Closed days"}
    description={selected ? formatStayDate(date) + " · Closed " + formatHotelDateTime(selected.closed_at) + " PHT" : undefined}
    onClose={fromList ? back : dismiss} focusableBody={!!selected && !allowExport}
    footer={<div className="staff-task-actions">
      {fromList && <button className="btn btn-soft" type="button" onClick={back}>Back to closed days</button>}
      <button className="btn btn-primary" type="button" onClick={dismiss}>Done</button>
    </div>}>
    {selected ? <div className="na-stack">
      <Totals metrics={selected.snapshot} saved/>
      {allowExport && <>
        <div className="na-between"><h3>Finance review file</h3><CloseDownload date={date}/></div>
        <small>Excludes guest details. Downloading does not post to Finance.</small>
      </>}
    </div> : closes.length ? <ul className="na-history">{closes.map(day =>
      <li key={day.business_date}>
        <button type="button" onClick={() => select(day.business_date)}>
          <LockKeyhole size={18} aria-hidden/>
          <span><strong>{formatStayDate(day.business_date)}</strong>
            <small>Closed {formatHotelDateTime(day.closed_at)} PHT</small></span>
          <span><b>{cashMoney(day.snapshot.netReceipts)}</b><small>Net receipts</small></span>
          <ChevronRight size={16} aria-hidden/>
        </button>
      </li>)}</ul> : <p>No saved closes yet.</p>}
  </Modal>;
}
