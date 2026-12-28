"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useId, useState } from "react";
import { DownloadMenu } from "@/components/ui/download-menu";
import type { FinanceExportFormat } from "@/lib/finance-export";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import type { NightAudit } from "@/lib/hotel-operations";
import { saveBlob } from "@/lib/receipt-image";

import { ChevronRight, LockKeyhole } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalRows } from "@/components/ui/modal-parts";
import { cashMoney } from "@/lib/cash-shift-display";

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
  return <DownloadMenu className="oc-download" label={`Download closed day ${date}`} actions={formats.map(format => ({
    ...format, run: () => download(format.value), successMessage: `${format.label} download started.`,
  }))} />;
}

export default function FinanceCloseHistory({ closes, allowExport }: {
  closes: NightAudit["recentCloses"];
  allowExport: boolean;
}) {
  const heading = useId();
  const [date, select] = useState("");
  const selected = closes.find(day => day.business_date === date);
  return <section className="oc-card" aria-labelledby={heading}>
    <h3 id={heading}>Closed days</h3>
    {closes.length === 0 ? <p className="oc-subtle">No saved closes yet.</p> :
      <ul className="oc-lines">{closes.map(close =>
        <li key={close.business_date}>
          <button type="button" className="oc-history" onClick={() => select(close.business_date)}>
            <span className="oc-icon"><LockKeyhole size={17} aria-hidden/></span>
            <span>
              <strong><time dateTime={close.business_date}>{formatStayDate(close.business_date)}</time></strong>
              <small>Closed {formatHotelDateTime(close.closed_at)} PHT</small>
            </span>
            <span><strong>{cashMoney(close.snapshot.netReceipts)}</strong><small>Net receipts</small></span>
            <span>View summary<ChevronRight size={16} aria-hidden/></span>
          </button>
        </li>
      )}</ul>}
    {selected && <Modal isOpen className="staff-task-dialog oc-dialog" title="Saved close"
      description={formatStayDate(date) + " · Closed " + formatHotelDateTime(selected.closed_at) + " PHT"}
      onClose={() => select("")} footer={<div className="staff-task-actions"><ModalCloseButton>Done</ModalCloseButton></div>}>
      <div className="oc-stack">
        <ModalRows rows={[
          ["Room accrual", selected.snapshot.roomAccrual === null ? "Unresolved frozen rates" : cashMoney(selected.snapshot.roomAccrual)],
          ["Collections", cashMoney(selected.snapshot.received)],
          ["Refunds", cashMoney(selected.snapshot.refunds)],
          ["Net receipts", cashMoney(selected.snapshot.netReceipts)],
          ["Outstanding at close", cashMoney(selected.snapshot.outstanding)],
        ]}/>
        {allowExport && <div className="oc-row"><strong>Finance review file</strong><CloseDownload date={date}/></div>}
      </div>
    </Modal>}
  </section>;
}
