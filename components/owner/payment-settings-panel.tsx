"use client";

import { SlidingRail } from "@/components/ui/sliding-rail";
import { useCallback, useState, type ReactNode } from "react";
import { Ban, Check, CreditCard, FlaskConical, Power, TriangleAlert } from "lucide-react";
import { XenditCheckout, XenditPaymentChoice } from "@/components/booking/xendit-checkout";
import { Modal } from "@/components/ui/Modal";
import { PastChanges, changeTime } from "@/components/ui/past-changes";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { PAYMENT_SETTING_CHANGED_MESSAGE } from "@/lib/error-messages";
import { userMessage } from "@/lib/errors";
import type { DepositMethod } from "@/lib/online-checkout";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./payment-settings.css";

type Settings = {
  depositMethod: DepositMethod; version: number; xenditConfigured: boolean; lastUpdated: string | null; lastUpdatedBy: string | null;
  trail: { id: number; created_at: string; actorName: string; action: string; reason: string | null }[];
};

/* What each guest page shows, taken from the booking pages. */
const Phone = ({ on, live, children }: { on: boolean; live: boolean; children: ReactNode }) => <figure className="payment-phone" data-on={on || undefined} data-live={live || undefined}>
  <figcaption><b>{on ? "When on" : "When off"}</b>{live && <span>Guests see this now</span>}</figcaption><div className="payment-glass" inert>{children}</div></figure>;
const RoomPage = ({ on }: { on: boolean }) => <div className="payment-room">
  {!on && <p className="payment-notice">Online checkout is unavailable. <u>Contact Front Desk to book an available room.</u></p>}
  <h4>Room 304</h4><p>Deluxe King, floor 3</p><p className="payment-free">Available for these dates</p><span className="payment-cta" data-soft={!on || undefined}>{on ? "Book Room 304" : "Contact Front Desk to book"}</span></div>;
const PayPage = ({ on }: { on: boolean }) => on
  ? <XenditPaymentChoice deposit={5000} total={10000} balanceDue="At checkout"><XenditCheckout holdToken="sample" amount={5000} /></XenditPaymentChoice>
  : <div className="payment-room"><h4>Online checkout unavailable</h4><p>Try again or contact Front Desk for help with your reservation.</p><p>Your reservation is not confirmed. Your room remains held only until the deadline shown above. If it expires, search again for current availability.</p><span className="payment-cta">Retry checkout</span><span className="payment-cta" data-soft>Contact Front Desk</span></div>;

export default function PaymentSettingsPanel({ notify }: { notify: (message: string, tone?: "info" | "success" | "warning" | "error") => void }) {
  const [data, setData] = useState<Settings>(), [failed, setFailed] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setFailed(false);
    try {
      const response = await fetchPublic("/api/owner/data?section=payments", { cache: "no-store", signal }), body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !body.data) throw new Error("Payment settings unavailable");
      setData(body.data);
    } catch { if (!signal?.aborted) setFailed(true); }
  }, []);
  useInitialLoad(load);
  const notice = failed && <div className="si-box hs-cleared" role="alert"><span>{data ? "The latest payment state could not be loaded." : "Payment settings could not be loaded."}</span><button type="button" className="si-button" onClick={() => void load()}>Try again</button></div>;
  if (data) return <OnlinePayment data={data} notice={notice} reload={load} notify={notify} />;
  return <section className="si-workspace gv hs payment" aria-label="Online payment"><header className="si-title"><h1>Online payment</h1></header>{notice || <p role="status">Loading payment settings…</p>}</section>;
}

function OnlinePayment({ data, notice, reload, notify }: { data: Settings; notice: ReactNode; reload: () => Promise<void>; notify: (message: string, tone?: "success") => void }) {
  const [step, setStep] = useState(1), [side, setSide] = useState<boolean>(), [asking, setAsking] = useState(false);
  const on = data.depositMethod === "xendit", ready = data.xenditConfigured, live = on && ready, shown = side ?? live;
  async function save(reason: string) {
    const response = await fetchPublic("/api/admin/deposit-method", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ depositMethod: on ? "off" : "xendit", reason, version: data.version }) });
    const body = await readResponse(response);
    if (!response.ok) {
      if (response.status === 409) await reload();
      throw new Error(/changed/i.test(body.error ?? "") ? PAYMENT_SETTING_CHANGED_MESSAGE : body.error);
    }
    setAsking(false); setSide(undefined);
    notify(on ? "Online payment is off. Guests are asked to contact Front Desk." : "Online payment is on. Guests can book and pay online again.");
    await reload();
  }
  return <section className="si-workspace gv hs payment" aria-label="Online payment">
    <header className="si-title"><div><h1>Online payment</h1><p className="gv-muted">Whether guests can book and pay on the website</p></div></header>
    {notice}

    <section className="gv-hero payment-hero" aria-label="Current state" data-live={live || undefined}>
      <span className="payment-lamp" aria-hidden="true">{live ? <Check size={30} strokeWidth={2.6} /> : on ? <TriangleAlert size={28} /> : <Ban size={28} />}</span>
      <div><p className="payment-state" role="status">{live ? "Guests can pay online now" : on ? "Guests cannot pay yet" : "Guests cannot pay online"}</p>
        <p>{live ? "With GCash or Maya, through Xendit." : on ? "Online payment is on, but the Xendit test account is not fully set up. Ask your system administrator." : "The website asks them to contact Front Desk."}</p>
        {data.lastUpdated && <p>Last changed {changeTime(data.lastUpdated)}{data.lastUpdatedBy && ` by ${data.lastUpdatedBy}`}</p>}</div>
      <button type="button" className="si-button" disabled={!on && !ready} onClick={() => setAsking(true)}><Power size={17} aria-hidden />{on ? "Turn off" : "Turn on"}</button>
    </section>
    <p className="payment-test"><FlaskConical size={20} aria-hidden /><span><b>Test mode. No real money moves.</b> Payments made on the website are practice only. Do not count them as income.</span></p>

    <section className="si-box payment-view" aria-labelledby="payment-see">
      <header><h2 id="payment-see">What guests see</h2>
        <SlidingRail active={String(step)} role="group" aria-label="Guest page">{["Choosing a room", "Paying"].map((name, index) => <button key={name} type="button" aria-pressed={step === index} onClick={() => setStep(index)}>{name}</button>)}</SlidingRail>
        <SlidingRail active={String(shown)} className="payment-side" role="group" aria-label="Compare">{[true, false].map(value => <button key={String(value)} type="button" aria-pressed={shown === value} onClick={() => setSide(value)}>When {value ? "on" : "off"}</button>)}</SlidingRail></header>
      <div className="payment-pair" data-show={shown ? "on" : "off"}>{[true, false].map(value => <Phone key={String(value)} on={value} live={live === value}>{step ? <PayPage on={value} /> : <RoomPage on={value} />}</Phone>)}</div>
      <p className="payment-foot">Sample room and amounts. Buttons in the preview do nothing.</p>
    </section>

    <div className="payment-duo">
      <section className="si-box" aria-labelledby="payment-effect"><h2 id="payment-effect">If you turn it off</h2><Effects /></section>
      <section className="si-box" aria-labelledby="payment-past"><h2 id="payment-past">Past changes</h2>
        <PastChanges changes={data.trail.map(entry => { const toggled = entry.action === "admin_update_deposit_method"; return { id: entry.id, at: entry.created_at, by: entry.actorName, reason: entry.reason, icon: toggled ? <Power size={16} /> : <CreditCard size={16} />, what: toggled ? "Online payment switched" : "Payment account changed" }; })} /></section>
    </div>
    {asking && <Confirm on={on} close={() => setAsking(false)} save={save} />}
  </section>;
}

const STOPS = ["New bookings on the website", "First payment for rooms guests are holding now"], STAYS = ["Bookings already made", "Bookings made by Front Desk", "Payments taken at the hotel"];
const Effects = () => <div className="payment-effects"><div><h3>Stops</h3><ul data-kind="stop">{STOPS.map(text => <li key={text}><Ban size={17} aria-hidden />{text}</li>)}</ul></div><div><h3>Keeps working</h3><ul>{STAYS.map(text => <li key={text}><Check size={17} aria-hidden />{text}</li>)}</ul></div></div>;

function Confirm({ on, close, save }: { on: boolean; close: () => void; save: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState(""), [tried, setTried] = useState(false), bad = reason.trim().length < 3;
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit() {
    setTried(true);
    if (bad) { document.getElementById("payment-reason")?.focus(); return; }
    setBusy(true); setError("");
    try { await save(reason.trim()); } catch (cause) { setError(userMessage(cause, "The change could not be confirmed. Close this and check the current state.")); setBusy(false); }
  }
  return <Modal isOpen onClose={() => { if (!busy) close(); }} title={on ? "Turn off online payment?" : "Turn on online payment?"} description={on ? "It takes effect at once" : "Guests can book and pay online at once"} className="staff-task-dialog ax-dialog hs-dialog"
    aside={on ? <><h3>What this does</h3><Effects /></> : <><h3>After this</h3><p className="modal-aside-value">On</p><p data-tone="warn">Still in test mode. Guests can confirm a booking with a practice payment, and no real money arrives.</p></>}
    footer={<div className="staff-task-actions"><button type="button" className="btn btn-soft" disabled={busy} onClick={close}>{on ? "Keep it on" : "Keep it off"}</button><button type="submit" form="payment-form" className="btn btn-accent" data-danger={on || undefined} disabled={busy}>{busy ? "Saving…" : on ? "Turn off" : "Turn on"}</button></div>}>
    <form id="payment-form" className="hs-form payment-form" noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
      {error && <p className="payment-error" role="alert">{error}</p>}
      <div className="hs-field"><label htmlFor="payment-reason">{on ? "Why are you turning it off?" : "Why are you turning it on?"}</label><textarea id="payment-reason" rows={3} maxLength={500} placeholder={on ? "Example: GCash test page is not opening" : "Example: test page is working again"} value={reason} aria-invalid={tried && bad || undefined} aria-describedby={tried && bad ? "payment-reason-error" : undefined} onChange={event => setReason(event.target.value)} />{tried && bad && <span id="payment-reason-error" role="alert">Write a short reason. It appears in past changes.</span>}</div>
    </form></Modal>;
}
