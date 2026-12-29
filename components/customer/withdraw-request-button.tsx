"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { Modal } from "@/components/ui/Modal";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function WithdrawRequestButton({ id, version, service, multiple }: { id: string; version: number; service: string; multiple: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function withdraw() {
    setBusy(true); setError("");
    try {
      const response = await fetchPublic(`/api/account/requests/${id}/withdraw`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version }) });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error ?? "Unable to withdraw. Try again.");
      router.refresh(); setConfirming(false);
    } catch (e) { setError(userMessage(e, "Unable to withdraw. Try again.")); }
    finally { setBusy(false); }
  }
  const close = () => {
    if (!busy) { setConfirming(false); setError(""); }
  };
  return <>
    <button type="button" className="gr-link gr-withdraw" aria-label={"Withdraw " + service}
      onClick={() => setConfirming(true)}>Withdraw</button>
    <Modal isOpen={confirming} onClose={close} title="Withdraw this service?" className="guest-task-panel gr-confirm"
      confirmDiscard={false} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}
      footer={<div className="cgr-modal-actions">
        <button type="button" className="btn btn-soft" disabled={busy} onClick={close}>Go back</button>
        <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void withdraw()}>
          {busy ? "Withdrawing…" : "Withdraw"}
        </button>
      </div>}>
      <div className="gr-confirm-body">
        <b>{service}</b>
        <p>{multiple ? "Your other services will stay in the queue." : "Front Desk will stop processing this service."}</p>
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  </>;
}
