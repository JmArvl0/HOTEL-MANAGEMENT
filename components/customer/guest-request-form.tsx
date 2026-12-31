"use client";
import { RepairFields, repairPayload, type RepairDraft } from "@/components/maintenance/repair-fields";
import { FormFieldError, formFieldProps } from "@/components/ui/form-field-errors";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, ChevronRight, ConciergeBell, Plus, Send } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { countedItems, RequestGallery, RequestTray, ServiceDrawing } from "./guest-request-gallery";
import "./guest-requests.css";
import { RequestQuantity } from "./request-quantity";
import { RoomWishes, RequestedCheckout } from "./stay-request-fields";
import { clock } from "./concierge-ticket";
import { initialServiceStay, ServiceStayField, ServiceSubmitted, type ServiceStay } from "./service-stay";
import { useServiceSheet } from "./use-service-sheet";
import type { RequestOption } from "@/lib/request-options";

const maxDescriptionLength = 500;


export function GuestRequestForm({ reservations, options, scope, featured, openInitially = false }: {
  reservations: ServiceStay[];
  options: RequestOption[];
  scope?: ReactNode; featured?: ReactNode; openInitially?: boolean;
}) {
  const router = useRouter();
  const formId = useId();
  const canRequest = !!reservations.length && !!options.length;
  const { open, setOpen, loading, fields, error, warning, clearErrors, showFields, send } =
    useServiceSheet(openInitially && canRequest, "/api/account/requests");
  const [stayId, setStayId] = useState(() => initialServiceStay(reservations));
  const stay = reservations.find(item => item.id === stayId);
  const [selected, setSelected] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const [checkOut, setCheckOut] = useState("");
  const [preference, prefer] = useState("");
  const [leaveBy, setLeaveBy] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const quantityNote = options
    .filter(({ value }) => selected.includes(value) && countedItems.has(value))
    .map(({ label, value }) => label + " × " + (counts[value] ?? 1))
    .join(", ");
  const changes = selected.some(type => ["room_change","stay_extension","late_check_out"].includes(type));
  const instructions = [quantityNote, preference && preference !== "Other" && "Room preference · " + preference,
    leaveBy && "Late checkout · Leave by " + clock(leaveBy)].filter(Boolean).join("\n");
  const noteLimit = maxDescriptionLength - (instructions ? instructions.length + 1 : 0);
  const [note, setNote] = useState("");
  const [repair, setRepair] = useState<RepairDraft>({});
  const maintenance = selected.includes("maintenance");
  const asked = options.filter(({ value }) => selected.includes(value));
  const [submitted, setSubmitted] = useState<ServiceStay | null>(null);

  function resetStayDetails() {
    prefer("");
    setLeaveBy("");
    setCheckOut("");
  }

  function updateCount(value: string, next: number) {
    setCounts(prev => ({ ...prev, [value]: next }));
  }

  function toggle(value: string) {
    if (value === "maintenance" && maintenance) {
      if (note === repair.template) setNote("");
      setRepair({});
    }
    if (value === "stay_extension") setCheckOut("");
    if (value === "room_change") prefer("");
    if (value === "late_check_out") setLeaveBy("");
    if (countedItems.has(value)) setCounts(prev => ({ ...prev, [value]: 1 }));
    setSelected((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || !stay || !asked.length || (maintenance && repair.busy)) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const requestedCheckOut = String(form.get("requestedCheckOut") ?? "");
    const payload = {
      ...(maintenance ? { repair: repairPayload(repair, note) } : {}),
      reservationId: String(form.get("reservationId")),
      requestTypes: asked.map(option => option.value),
      description: [instructions, String(form.get("description") ?? "").trim()].filter(Boolean).join("\n") || undefined,
      ...(selected.includes("stay_extension") ? { requestedCheckOut } : {}),
    };
    if ((payload.description?.length ?? 0) > maxDescriptionLength) {
      const errors = { description: "Shorten the note to " + noteLimit + " characters to include quantities." };
      showFields(formElement, errors);
      return;
    }
    if (!await send(formElement, payload)) return;
    setSubmitted(stay);
    setRepair({});
    setReview(false);
    resetStayDetails();
    setSelected([]);
    setCounts({});
    setNote("");
    router.refresh();
  }

  function close() {
    if (loading) return;
    clearErrors();
    setOpen(false);
    setRepair({});
    setReview(false);
    resetStayDetails();
    setSelected([]);
    setCounts({});
    setNote("");
    setSubmitted(null);
    if (openInitially && stay) {
      router.replace(`/account/requests?reservation=${encodeURIComponent(stay.id)}`, { scroll: false });
    }
  }

  function viewHistory() {
    if (!submitted) return;
    setOpen(false);
    setSubmitted(null);
    router.replace(`/account/requests?reservation=${encodeURIComponent(submitted.id)}#request-history`);
  }

  function changeStep(toReview: boolean) {
    setReview(toReview);
    clearErrors();
    // The dialog stays mounted, preserving its focus trap and return target.
    requestAnimationFrame(() => {
      const form = document.getElementById(formId);
      form?.focus({ preventScroll: true });
      form?.closest(".modal-body")?.scrollTo?.(0, 0);
    });
  }

  function begin(toReview = false) {
    setReview(toReview);
    setOpen(true);
  }

  const stepTitle = submitted ? "Request submitted" : review ? "Review request" : "Choose services";
  return <>
    <header className="gr-header">
      <h1>My requests</h1>
      {canRequest && <button type="button" className="btn btn-accent" onClick={() => begin()}>
        <Plus size={16} aria-hidden="true" />Make a request
      </button>}
    </header>
    {scope}
    <div className="gr-service-layout" id="request-history" data-active={!!featured} data-picked={!!asked.length}>
      {canRequest ? <section className="gr-services" aria-label="Room services">
        <RequestGallery options={options} selected={selected} toggle={toggle} />
      </section> : <section className="gr-panel gr-empty">
        <ServiceDrawing kind="bell" />
        <h2>{!reservations.length ? "No eligible stay" : "Online requests unavailable"}</h2>
        {!reservations.length ? <>
          <p>Requests are available for confirmed or checked-in stays.</p>
          <Link href="/my-reservations" className="gr-link">My reservations <ArrowRight size={16} aria-hidden="true" /></Link>
        </> : <p>Please contact Front Desk for assistance.</p>}
      </section>}
      <div className="gr-side">
        {canRequest && <div className="gr-tray-wrap">
          <RequestTray items={asked} counts={counts} stay={stay} remove={toggle} updateCount={updateCount} review={() => begin(true)} />
        </div>}
        {featured}
        <Link href="/account/help" className="gr-panel gr-help">
          <ConciergeBell size={20} aria-hidden="true" /> Help &amp; support <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </div>
    <Modal isOpen={open} onClose={close} title={stepTitle} size={review || submitted ? "md" : "xl"}
      className={"customer-guest-request-dialog guest-task-panel" + (review || submitted ? " gr-review" : "")}
      unsaved={!submitted && !!(note || checkOut || repair.photo || repair.flags?.length || selected.length)}
      closeOnOverlayClick={!loading && !repair.busy} closeOnEscape={!loading && !repair.busy} showCloseButton={!loading && !repair.busy}
      footer={<div className="cgr-modal-actions">{submitted ? <>
        <button type="button" className="btn btn-soft" onClick={() => setSubmitted(null)}>Submit another request</button>
        <button type="button" className="btn btn-accent" onClick={viewHistory}>View request history</button>
      </> : <>
        <ModalCloseButton disabled={loading || repair.busy}>Cancel</ModalCloseButton>
        {review ? <button key="submit" type="submit" form={formId} className="btn btn-accent" disabled={loading || !stay || !asked.length || repair.busy}>
          <Send size={15} aria-hidden="true" />{loading ? "Submitting…" : "Submit request"}
        </button> : <button key="review" type="button" className="btn btn-accent" disabled={!asked.length || !stay}
          onClick={event => { event.preventDefault(); changeStep(true); }}>
          Review request <ArrowRight size={16} aria-hidden="true" />
        </button>}
      </>}</div>}>
      {submitted ? <ServiceSubmitted stay={submitted} title="Submitted — Front Desk will review"
        detail={warning || "Track each service in your request history."} />
      : <form id={formId} tabIndex={-1} aria-label={stepTitle} className="cgr-form" onSubmit={submit} inert={loading}>
        <ServiceStayField stays={reservations} selected={stay} onChange={event => {
          setStayId(event.target.value);
          resetStayDetails();
          clearErrors();
        }} />
        <FormFieldError errors={fields} field="requestTypes" prefix="request" />
        {!review ? <fieldset className="customer-request-options">
          <legend>{asked.length ? asked.length + (asked.length === 1 ? " service in your tray" : " services in your tray") : "Choose one or more"}</legend>
          <RequestGallery inDialog options={options} selected={selected} toggle={toggle} />
        </fieldset> : <>
          <div className="gr-spread"><b>Your tray</b>
            <button type="button" className="gr-link" disabled={repair.busy} onClick={() => changeStep(false)}>Edit services</button>
          </div>
          <ul className="gr-lines">
            {asked.map(option => <li key={option.value}>
              <ServiceDrawing kind={option.value} />
              <b>{option.label}</b>
              {countedItems.has(option.value) && <RequestQuantity label={option.label} value={counts[option.value] ?? 1}
                onChange={value => updateCount(option.value, value)} />}
            </li>)}
          </ul>
          {selected.includes("room_change") && <RoomWishes value={preference} onChange={prefer} />}
          {selected.includes("stay_extension") && <RequestedCheckout current={stay?.check_out} value={checkOut} onChange={setCheckOut} errors={fields} />}
          {selected.includes("late_check_out") && <label>Preferred departure time (optional)
            <input type="time" value={leaveBy} onChange={event => setLeaveBy(event.target.value)} />
          </label>}
          {changes && <small>Front Desk will confirm availability and any extra cost. Your booking stays the same until then.</small>}
          {changes && asked.length > 1 && <small>These instructions go to all selected services.</small>}
          {maintenance ? <RepairFields draft={repair} setDraft={setRepair} issue={note} setIssue={setNote} role="guest" disabled={loading}>
            <label>What needs attention?{preference === "Other" && " Include your room preference."}
              <textarea name="description" rows={3} value={note} onChange={e => setNote(e.target.value)}
                maxLength={noteLimit} placeholder="Describe the issue or add instructions" {...formFieldProps(fields, "description", "request")} />
              <FormFieldError errors={fields} field="description" prefix="request" />
            </label>
          </RepairFields> : <label>{preference === "Other" ? "What would you prefer?" : "Instructions (optional)"}
            <textarea name="description" rows={3} value={note} required={preference === "Other"} onChange={e => setNote(e.target.value)}
              maxLength={noteLimit} placeholder="Add a delivery time or instructions for all services" {...formFieldProps(fields, "description", "request")} />
            <FormFieldError errors={fields} field="description" prefix="request" />
          </label>}
          {error && <HavenErrorAlert title="Request needs attention" body={error} variant="customer" />}
        </>}
      </form>}
    </Modal>
  </>;
}
