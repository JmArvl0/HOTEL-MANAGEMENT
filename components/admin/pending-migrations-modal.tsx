"use client";
import { useState } from "react";
import { Copy, Check, Terminal } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type { MigrationLedgerRow } from "@/lib/system-health";

export function PendingMigrationsModal({ open, onClose, pending, onCopied }: {
  open: boolean; onClose: () => void; pending: MigrationLedgerRow[]; onCopied: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    setFailed(false); setCopied(false);
    try { await navigator.clipboard.writeText("supabase db push"); } catch { setFailed(true); return; }
    setCopied(true);
    onCopied();
  };
  return (
    <Modal className="staff-task-dialog hp-confirm" size="lg" isOpen={open} onClose={onClose} title="Pending migrations" description={pending.length ? `${pending.length} local migration${pending.length === 1 ? " is" : "s are"} missing from the live database.` : undefined} footer={<button type="button" className="btn btn-soft" onClick={onClose}>Back to ledger</button>}>
      {pending.length === 0 ? (
        <p>No pending migrations.</p>
      ) : (
        <div className="sys-pending-scroll"><table aria-label="Pending migrations"><colgroup><col className="col-version" /><col /></colgroup><thead><tr><th>Version</th><th>Filename</th></tr></thead>
          <tbody>{pending.map((row) => {
            const file = `${row.version}_${row.name}.sql`;
            return (
            <tr key={row.version}><td><code className="version-code">{row.version}</code></td><td><code className="sys-pending-file" title={file}>{file}</code></td></tr>
            );
          })}</tbody></table></div>
      )}
      {!!pending.length && <div className="sys-cli-box">
        <span className="sys-cli-code"><Terminal size={16} aria-hidden="true" /><code>supabase db push</code></span>
          <button type="button" className="btn btn-soft sys-cli-copy" onClick={copy} aria-label="Copy supabase db push command">
            {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{failed ? "Copy unavailable" : copied ? "Copied" : "Copy"}
          </button></div>}
    </Modal>
  );
}
