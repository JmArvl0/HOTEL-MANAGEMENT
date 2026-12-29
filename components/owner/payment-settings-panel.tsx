"use client";

import { useCallback, useRef, useState } from "react";
import Image from "next/image";
import { Ban, BedDouble, Check, CircleAlert, CreditCard, FlaskConical, History, Info, Power } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { PastChanges, changeTime } from "@/components/ui/past-changes";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { PAYMENT_SETTING_CHANGED_MESSAGE } from "@/lib/error-messages";
import { userMessage } from "@/lib/errors";
import type { DepositMethod } from "@/lib/online-checkout";
import type { SystemHealth } from "@/lib/system-health";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "./payment-settings.css";

type Settings = {
  depositMethod: DepositMethod; version: number; xenditConfigured?: boolean;
  lastUpdated: string | null; lastUpdatedBy: string | null;
  trail?: { id: number; created_at: string; actorName: string; action: string; reason: string | null }[];
};
type Notify = (message: string, tone?: "info" | "success" | "warning" | "error") => void;
type Props = { role?: "owner"; notify: Notify } | {
  role: "admin"; notify?: Notify; payments: NonNullable<SystemHealth["payments"]>;
  gateway: SystemHealth["gateway"]; onRefresh?: () => void;
};

// Admin sees the existing health snapshot, never the Owner-only history request.
export default function PaymentSettingsPanel(props: Props) {
  if (props.role !== "admin") return <OwnerSettings notify={props.notify} />;
  const { payments, gateway, notify, onRefresh } = props;
  return <OnlinePayment admin notify={notify} reload={onRefresh} data={{
    depositMethod: payments.depositMethod, version: payments.version,
    lastUpdated: payments.lastUpdated, lastUpdatedBy: payments.configuredBy,
    xenditConfigured: gateway?.xenditConfigured,
  }} />;
}

function OwnerSettings({ notify }: { notify: Notify }) {
  const [data, setData] = useState<Settings>();
  const [failed, setFailed] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/owner/data?section=payments", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !body.data) throw new Error("Payment settings unavailable");
      setData(body.data);
      setFailed(false);
    } catch { if (!signal?.aborted) setFailed(true); }
  }, []);
  useInitialLoad(load);
  return <>
    {failed && <div className="si-workspace"><div className="si-box si-heading pay-retry" role="alert">
      Payment settings could not be verified.
      <button className="si-button" onClick={() => void load()}>Try again</button>
    </div></div>}
    {data ? <OnlinePayment data={data} stale={failed} notify={notify} reload={load} />
      : !failed && <p role="status">Loading payment settings…</p>}
  </>;
}

function Effects({ enabled }: { enabled: boolean }) {
  const Mark = enabled ? Check : Ban;
  return <div className="pay-effects">
    <div><h3>{enabled ? "Available online" : "Pauses"}</h3>
      <ul data-paused={!enabled}>
        <li><Mark size={16} aria-hidden />New website bookings</li>
        <li><Mark size={16} aria-hidden />First payment on held rooms</li>
      </ul>
    </div>
    <div><h3>Unchanged</h3><ul>
      {["Confirmed reservations", "Front Desk bookings", "Payments at the hotel"].map(text =>
        <li key={text}><Check size={16} aria-hidden />{text}</li>)}
    </ul></div>
  </div>;
}

// Keep the guest sample informational. There is no hold token or payment handler.
function GuestPreview({ enabled, current }: { enabled: boolean; current: boolean }) {
  const [room, showRoom] = useState(false);
  return <section className="si-box pay-card" aria-label="Guest preview">
    <header className="si-heading"><h2>Guest preview</h2>
      <SlidingRail active={String(room)} role="group" aria-label="Guest page">
        <button type="button" aria-pressed={room} onClick={() => showRoom(true)}><BedDouble size={16} aria-hidden />Room</button>
        <button type="button" aria-pressed={!room} onClick={() => showRoom(false)}><CreditCard size={16} aria-hidden />Checkout</button>
      </SlidingRail>
    </header>
    <div className="pay-stage">
      <div className="si-heading"><b>When {enabled ? "on" : "off"}</b>{current && <span className="pay-state" data-ok>Current view</span>}</div>
      <div className="pay-sample" aria-live="polite">
        {room ? <>
          <Image src="/room-samples/deluxe-king-room.webp" alt="" width={360} height={175} unoptimized />
          <h3>Deluxe King</h3><p>Room 304 · Floor 3</p>
          {!enabled && <p>Online checkout is unavailable.</p>}
        </> : enabled ? <>
          <h3>Pay your deposit</h3>
          <dl><div><dt>Room total</dt><dd>₱10,000</dd></div><div><dt>Due at checkout</dt><dd>₱5,000</dd></div></dl>
          <div>Deposit today<strong>₱5,000</strong><p>GCash or Maya via Xendit</p></div>
        </> : <>
          <h3>Online checkout unavailable</h3>
          <p>Your booking is unconfirmed. Retry before the room hold expires or contact Front Desk for help.</p>
        </>}
        <span className="pay-example-action" data-on={enabled}>{enabled ? room ? "Book Room 304" : "Continue to payment" : "Contact Front Desk"}</span>
      </div>
    </div>
    <p className="pay-caption">Sample room and deposit</p>
  </section>;
}

function OnlinePayment({ data, admin = false, stale, notify, reload }: {
  data: Settings; admin?: boolean; stale?: boolean; notify?: Notify; reload?: () => void;
}) {
  const { depositMethod, lastUpdated, lastUpdatedBy, version, xenditConfigured: ready } = data;
  const on = depositMethod === "xendit";
  const [preview, setPreview] = useState<boolean>();
  const [detail, setDetail] = useState<"history" | "setup" | null>(null);
  const [request, setRequest] = useState<{ on: boolean; version: number }>();
  const [pendingVersion, setPendingVersion] = useState<number>();
  const pending = pendingVersion === version;
  const available = on && ready === true;
  const shown = preview ?? !on;
  const state = stale ? "Unverified" : pending ? "Refreshing" : !on ? "Off" : ready === undefined ? "Unknown" : ready ? "On" : "Setup required";
  const expired = request && (request.version !== version || request.on !== on || stale || (!request.on && !ready));
  async function save(reason: string) {
    if (!request || expired) throw new Error(PAYMENT_SETTING_CHANGED_MESSAGE);
    const response = await fetchPublic("/api/admin/deposit-method", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ depositMethod: request.on ? "off" : "xendit", reason, version: request.version }),
    });
    const body = await readResponse(response);
    if (!response.ok) {
      if (response.status === 409) await reload?.();
      throw new Error(/changed/i.test(body.error ?? "") ? PAYMENT_SETTING_CHANGED_MESSAGE : body.error);
    }
    setPendingVersion(request.version);
    setRequest(undefined);
    setPreview(undefined);
    notify?.(request.on ? "Online payment is off. Guests are asked to contact Front Desk." : "Online payment is on. Guests can book and pay online again.");
    await reload?.();
  }

  return <section className="si-workspace pay-diagnostics" aria-label="Online payment">
    <div className="pay-layout">
      <section className="si-box pay-card">
        <div className="pay-head">
          <span className="pay-mark"><CreditCard size={23} aria-hidden /></span>
          <div><h2>Online checkout <span className="pay-state" data-ok={available && !pending && !stale || undefined}>{state}</span></h2>
            <p className="pay-caption" role="status">{stale ? "Last known settings" : pending ? "Checking the updated setting…" :
              available ? "Guests can pay online now" : !on ? "Guests cannot pay online" :
              ready === undefined ? "Check the gateway status" : "Guests cannot pay yet"}</p>
          </div>
          <button type="button" className="si-button" disabled={pending || stale || (!on && !ready)}
            onClick={() => setRequest({ on, version })}><Power size={16} aria-hidden />Turn {on ? "off" : "on"}</button>
        </div>
        {ready !== true && <p className="pay-alert"><CircleAlert size={18} aria-hidden />{ready === undefined ? "Xendit status is unavailable. Run checks again." :
          admin ? "Check the Xendit test secret, webhook token and HTTPS app address." : "Ask your administrator to finish Xendit setup."}</p>}
        <p className="pay-alert"><FlaskConical size={18} aria-hidden />Xendit test mode can confirm a booking with a practice payment. No real money arrives.</p>
        <div className="pay-setting">
          <h3>Preview a setting</h3>
          <SlidingRail active={String(shown)} role="group" aria-label="Preview online payment">
            {[true, false].map(value => <button key={String(value)} type="button" aria-pressed={shown === value}
              onClick={() => setPreview(value)}>When {value ? "on" : "off"}</button>)}
          </SlidingRail>
        </div>
        <Effects enabled={shown} />
        <div className="si-actions">
          {!admin && <button type="button" className="si-button" onClick={() => setDetail("history")}><History size={16} aria-hidden />Change history</button>}
          <button type="button" className="si-button" onClick={() => setDetail("setup")}><Info size={16} aria-hidden />Setup details</button>
        </div>
      </section>
      <GuestPreview enabled={shown} current={!pending && !stale && (ready !== undefined || !on) && shown === available} />
    </div>
    {detail && <Modal isOpen title={detail === "setup" ? "Payment setup" : "Payment history"}
      className="staff-task-dialog pay-dialog" onClose={() => setDetail(null)} footer={<ModalCloseButton>Done</ModalCloseButton>}>
      {detail === "setup" ? <dl className="pay-setup">
        <div><dt>Online payment setting</dt><dd>{on ? "On" : "Off"}</dd></div>
        <div><dt>Xendit sandbox</dt><dd>{ready === undefined ? "Unknown" : ready ? "Configured" : "Not configured"}</dd></div>
        {admin && <div><dt>Webhook</dt><dd><code>/api/webhooks/xendit</code></dd></div>}
        <div><dt>Last changed</dt><dd>{lastUpdated ? changeTime(lastUpdated) : "Unknown"}</dd></div>
        <div><dt>Changed by</dt><dd>{lastUpdatedBy || "Unknown"}</dd></div>
      </dl> : <PastChanges changes={(data.trail ?? []).map(entry => {
        const toggled = entry.action === "admin_update_deposit_method";
        return { id: entry.id, at: entry.created_at, by: entry.actorName, reason: entry.reason,
          icon: toggled ? <Power size={16} /> : <CreditCard size={16} />, what: toggled ? "Online payment switched" : "Payment account changed" };
      })} />}
    </Modal>}
    {request && <Confirm on={request.on} expired={!!expired} close={() => setRequest(undefined)} save={save} />}
  </section>;
}

function Confirm({ on, expired, close, save }: {
  on: boolean; expired: boolean; close: () => void; save: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState(""), [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const bad = reason.trim().length < 3;
  const action = on ? "Turn off" : "Turn on";
  async function submit() {
    if (busy || expired) return;
    setTried(true);
    if (bad) { field.current?.focus(); return; }
    setBusy(true); setError("");
    try { await save(reason.trim()); }
    catch (cause) { setError(userMessage(cause, "The change could not be confirmed. Check the current setting.")); setBusy(false); }
  }
  return <Modal isOpen onClose={() => { if (!busy) close(); }} title={action + " online payment?"} initialFocusRef={field}
    className="staff-task-dialog pay-dialog" closeOnEscape={!busy} closeOnOverlayClick={!busy}
    aside={<><h3>After this change</h3><Effects enabled={!on} /></>}
    footer={<div className="staff-task-actions">
      <ModalCloseButton disabled={busy}>{on ? "Keep it on" : "Keep it off"}</ModalCloseButton>
      <button type="submit" form="payment-form" className="btn btn-accent" data-danger={on || undefined} disabled={busy || expired}>{busy ? "Saving…" : action}</button>
    </div>}>
    <form id="payment-form" noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
      {!on && <p>Practice payments can confirm a booking without collecting real money.</p>}
      {(error || expired) && <p role="alert">{expired ? PAYMENT_SETTING_CHANGED_MESSAGE : error}</p>}
      <label htmlFor="payment-reason">Reason for change</label>
      <textarea ref={field} id="payment-reason" rows={4} maxLength={500} disabled={busy || expired}
        placeholder="Why is this changing?" value={reason} aria-invalid={tried && bad || undefined}
        aria-describedby={tried && bad ? "payment-reason-error" : undefined} onChange={event => setReason(event.target.value)} />
      {tried && bad && <span id="payment-reason-error" role="alert">Write a short reason. It appears in past changes.</span>}
    </form>
  </Modal>;
}
