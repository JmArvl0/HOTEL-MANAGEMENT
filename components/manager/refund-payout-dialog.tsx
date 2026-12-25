"use client";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, ModalRows, ModalTiles } from "@/components/ui/modal-parts";
import { cashExpected, cashMoney, type CashRecord } from "@/lib/cash-shift-display";

const PAYOUT_METHODS = [
  { value: "gcash", label: "GCash", hint: "Use the GCash reference" },
  { value: "cash", label: "Cash from drawer", hint: "Leaves the open drawer" },
  { value: "bank_transfer", label: "Bank transfer", hint: "Use the bank reference" },
  { value: "card", label: "Card reversal", hint: "Done outside HAVEN" },
];

type Props = { refund: CashRecord; drawer: CashRecord | null; basisLabel: ReactNode; onClose: () => void; onSaved: () => void };
export default function RefundPayoutDialog({ refund, drawer, basisLabel, onClose, onSaved }: Props) {
  const [method, setMethod] = useState("");
  const formId = useId();
  const [drawerId, setDrawerId] = useState("");
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cashDrawer, setCashDrawer] = useState(drawer);
  const [drawerReady, setDrawerReady] = useState(false);
  const [drawerError, setDrawerError] = useState("");
  const [drawerRetry, setDrawerRetry] = useState(0);
  useEffect(() => {
    if (method !== "cash") return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/accounting/ledger?section=active_drawer", { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (!response.ok || !Array.isArray(body.data?.cashShifts)) throw new Error("Current drawer unavailable. Refresh before recording a cash payout.");
        if (!controller.signal.aborted) { setCashDrawer(body.data.cashShifts.find((shift: CashRecord) => shift.status === "open") ?? null); setDrawerReady(true); setDrawerError(""); }
      } catch { if (!controller.signal.aborted) setDrawerError("Current drawer unavailable. Refresh before recording a cash payout."); }
    }
    void load(); return () => controller.abort();
  }, [method, drawerRetry]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !confirmed || !method || method === "cash" && (!drawerId || !drawerReady)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/accounting/refunds/" + refund.id + "/process", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, cashShiftId: method === "cash" ? drawerId : null, reference: reference.trim() })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to record this refund. Your payout details are preserved.");
      onSaved(); onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to confirm the result. Retry with the same payout details."); }
    finally { setBusy(false); }
  }
  const blocked = busy || !confirmed || !method || method === "cash" && (!drawerId || !drawerReady);
  const amount = cashMoney(refund.eligible_amount);
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="How did you pay this refund?" description="This records a payout you already made. HAVEN does not send the money." className="cash-count-dialog" closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy}
    footer={<div className="btn-row"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form={formId} className="btn btn-primary" disabled={blocked}>{busy ? "Recording refund…" : `Record ${amount} refund`}</button></div>}
    aside={<div className="cash-receipt">
      <p>Refund paid</p>
      <p className="cash-receipt-total">{amount}</p>
      <p>{basisLabel}</p>
      <ModalRows rows={[["Paid by", PAYOUT_METHODS.find(item => item.value === method)?.label ?? "Not chosen yet"],
        method === "cash" && ["Drawer", drawerId && cashDrawer ? `#${String(cashDrawer.id).slice(0, 8)}` : "Not confirmed yet"],
        ["Reference", reference.trim() || "Not entered yet"]]} />
    </div>}>
    <form id={formId} className="modal-stack" onSubmit={submit}>
      <ModalTiles legend="Payout method" hideLegend options={PAYOUT_METHODS} value={method} disabled={busy}
        onChange={value => { setMethod(value); setDrawerId(""); setConfirmed(false); setDrawerReady(false); setDrawerError(""); }} />
      {method === "cash" && <>
        <label className="modal-field">Cash drawer used<select required value={drawerId} disabled={busy || !drawerReady || !cashDrawer} onChange={event => setDrawerId(event.target.value)}><option value="">Confirm the drawer used</option>{drawerReady && cashDrawer && <option value={String(cashDrawer.id)}>{String(cashDrawer.location || "Front Desk")} · {String(cashDrawer.staff_name || "Cashier")} · #{String(cashDrawer.id).slice(0, 8)}</option>}</select></label>
        {drawerError ? <ModalNote tone="bad" role="alert">{drawerError} <button type="button" className="cash-text-action" onClick={() => { setDrawerError(""); setDrawerRetry(value => value + 1); }}>Refresh drawer</button></ModalNote>
          : !drawerReady ? <ModalNote role="status">Loading the current payout drawer…</ModalNote>
          : cashDrawer ? <ModalNote title={cashMoney(cashExpected(cashDrawer.opening_amount, cashDrawer.collected))}>Recorded available cash. HAVEN checks it again when you record the refund.</ModalNote>
          : <ModalNote tone="bad" role="alert">No drawer is open. Open the drawer before paying and recording a cash refund.</ModalNote>}
      </>}
      <label className="modal-field">Payout / transaction reference<input required minLength={2} maxLength={120} value={reference} disabled={busy} onChange={event => setReference(event.target.value)} /></label>
      <label className="modal-check"><input type="checkbox" required checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />I already paid this refund using the method and reference above.</label>
      {error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
    </form>
  </Modal>;
}
