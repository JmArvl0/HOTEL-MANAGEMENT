"use client";
import { RepairFields, repairPayload, type RepairDraft } from "@/components/maintenance/repair-fields";
import { FormFieldError, formFieldProps } from "@/components/ui/form-field-errors";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ChevronRight, Plus, Send } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ServiceArt } from "@/components/shared/service-art";
import "./guest-requests.css";
import { RequestQuantity } from "./request-quantity";
import { initialServiceStay, ServiceStayField, ServiceSubmitted, type ServiceStay } from "./service-stay";
import { useServiceSheet } from "./use-service-sheet";
import type { RequestOption } from "@/lib/request-options";

const maxDescriptionLength = 500;
const countedItems = new Set(["extra_towels", "extra_pillows"]);

export function GuestRequestForm({ reservations, options, scope, featured, openInitially = false }: {
  reservations: ServiceStay[];
  options: RequestOption[];
  scope?: ReactNode; featured?: ReactNode; openInitially?: boolean;
}) {
  const router = useRouter();
  const formId = useId();
  const { open, setOpen, loading, fields, error, warning, clearErrors, showFields, send } =
    useServiceSheet(openInitially, "/api/account/requests");
  const [stayId, setStayId] = useState(() => initialServiceStay(reservations));
  const stay = reservations.find(item => item.id === stayId);
  const [selected, setSelected] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const [checkOut, setCheckOut] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const quantityNote = options
    .filter(({ value }) => selected.includes(value) && countedItems.has(value))
    .map(({ label, value }) => label + " × " + (counts[value] ?? 1))
    .join(", ");
  const noteLimit = maxDescriptionLength - (quantityNote ? quantityNote.length + 1 : 0);
  const [note, setNote] = useState("");
  const [repair,setRepair]=useState<RepairDraft>({});
  const maintenance=selected.includes("maintenance");
  const asked = options.filter(({ value }) => selected.includes(value));
  const [submitted, setSubmitted] = useState<ServiceStay | null>(null);

  function toggle(value: string) {
    if (value === "maintenance" && maintenance) {
      if (note === repair.template) setNote("");
      setRepair({});
    }
    if (value === "stay_extension") setCheckOut("");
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
      ...(maintenance?{repair:repairPayload(repair,note)}:{}),
      reservationId: String(form.get("reservationId")),
      requestTypes: asked.map(option => option.value),
      description: [quantityNote, String(form.get("description") ?? "").trim()].filter(Boolean).join("\n") || undefined,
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
    setCheckOut("");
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
    setCheckOut("");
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


  const priority = ["extra_towels", "extra_pillows", "housekeeping", "maintenance"];
  const shortcuts = [...options].sort((a, b) => {
    const rank = (key: string) => priority.includes(key) ? priority.indexOf(key) : priority.length;
    return rank(a.value) - rank(b.value);
  }).slice(0, 4);
  const canRequest = !!reservations.length && !!options.length;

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

  function begin(value?: string) {
    if (value) toggle(value);
    setReview(!!value);
    setOpen(true);
  }

  const stepTitle = submitted ? "Request submitted" : review ? "Review request" : "Choose services";
  return <>
    <header className="gr-header">
      <div><h1>My requests</h1>{scope}</div>
      {canRequest && <button type="button" className="btn btn-accent" onClick={() => begin()}>
        <Plus size={16} aria-hidden="true" />Make a request
      </button>}
    </header>
    <div className="gr-split" id="request-history">
      {featured ?? <div className="gr-panel gr-empty">
        <div className="gr-illustration"><ServiceArt kind="bell" /></div>
        <h2>No active requests</h2>
      </div>}
      {canRequest ? <section className="gr-panel gr-quick">
        <div className="gr-between">
          <h2>Quick requests</h2>
          <button type="button" className="gr-link" onClick={() => begin()}>View all <ChevronRight size={16} aria-hidden="true" /></button>
        </div>
        <div className="gr-choices">
          {shortcuts.map(option => <button key={option.value} type="button" onClick={() => begin(option.value)}>
            <span className="gr-illustration"><ServiceArt kind={option.value} /></span>{option.label}
          </button>)}
        </div>
      </section> : <p className="gr-panel gr-empty">{!reservations.length
        ? "Requests are available for confirmed or checked-in stays."
        : "Online requests are unavailable. Please contact Front Desk."}</p>}
    </div>
    <Modal isOpen={open} onClose={close} title={stepTitle} size={review || submitted ? "md" : "xl"}
      className={"customer-guest-request-dialog guest-task-panel" + (review || submitted ? " gr-review" : "")}
      unsaved={!submitted && !!(note || checkOut || repair.photo || repair.flags?.length || selected.length)}
      closeOnOverlayClick={!loading} closeOnEscape={!loading} showCloseButton={!loading}
      footer={<div className="cgr-modal-actions">{submitted ? <>
        <button type="button" className="btn btn-soft" onClick={() => setSubmitted(null)}>Submit another request</button>
        <button type="button" className="btn btn-accent" onClick={viewHistory}>View request history</button>
      </> : <>
        <ModalCloseButton disabled={loading}>Cancel</ModalCloseButton>
        {review ? <button key="submit" type="submit" form={formId} className="btn btn-accent" disabled={loading || !stay || !asked.length || repair.busy}>
          <Send size={15} aria-hidden="true" />{loading ? "Submitting…" : "Submit request"}
        </button> : <button key="review" type="button" className="btn btn-accent" disabled={!asked.length || !stay}
          onClick={event => { event.preventDefault(); changeStep(true); }}>
          Review request <ArrowRight size={16} aria-hidden="true" />
        </button>}
      </>}</div>}>
      {submitted ? <ServiceSubmitted stay={submitted} title="Submitted — Front Desk will review"
        detail={warning || "Track each service in your request history."} />
      : <form id={formId} tabIndex={-1} aria-label={stepTitle} className="customer-request-form wide cgr-form" onSubmit={submit} inert={loading}>
        <ServiceStayField stays={reservations} selected={stay} onChange={event => {
          setStayId(event.target.value);
          clearErrors();
        }} />
        <FormFieldError errors={fields} field="requestTypes" prefix="request" />
        {!review ? <fieldset className="customer-request-options">
          <legend>{options.length > 12 ? "Select up to 12 services" : "Select one or more"}</legend>
          <div className="gr-choices gr-catalog">{options.map(option => {
            const checked = selected.includes(option.value);
            return <label key={option.value}>
              <input type="checkbox" name="requestType" value={option.value} checked={checked}
                disabled={!checked && selected.length >= 12} onChange={() => toggle(option.value)} />
              <span className="gr-tick">{checked ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}</span>
              <span className="gr-illustration"><ServiceArt kind={option.value} /></span>
              {option.label}
            </label>;
          })}</div>
        </fieldset> : <>
          <div className="gr-between"><b>Your services</b>
            <button type="button" className="gr-link" disabled={repair.busy} onClick={() => changeStep(false)}>Edit services</button>
          </div>
          <ul className="gr-lines">
            {asked.map(option => <li key={option.value}>
              <span className="gr-illustration"><ServiceArt kind={option.value} /></span>
              <b>{option.label}</b>
              {countedItems.has(option.value) && <RequestQuantity label={option.label} value={counts[option.value] ?? 1}
                onChange={value => setCounts(prev => ({ ...prev, [option.value]: value }))} />}
            </li>)}
          </ul>
          {selected.includes("stay_extension") && <label>Requested new check-out
            <input name="requestedCheckOut" type="date" value={checkOut} onChange={e => setCheckOut(e.target.value)}
              required {...formFieldProps(fields, "requestedCheckOut", "request")} />
            <FormFieldError errors={fields} field="requestedCheckOut" prefix="request" />
          </label>}
          {maintenance ? <RepairFields draft={repair} setDraft={setRepair} issue={note} setIssue={setNote} role="guest" disabled={loading}>
            <label>What needs attention?
              <textarea name="description" rows={3} value={note} onChange={e => setNote(e.target.value)}
                maxLength={noteLimit} placeholder="Describe the issue or add instructions" {...formFieldProps(fields, "description", "request")} />
              <FormFieldError errors={fields} field="description" prefix="request" />
            </label>
          </RepairFields> : <label>Instructions (optional)
            <textarea name="description" rows={3} value={note} onChange={e => setNote(e.target.value)}
              maxLength={noteLimit} placeholder="Add a delivery time or instructions for all services" {...formFieldProps(fields, "description", "request")} />
            <FormFieldError errors={fields} field="description" prefix="request" />
          </label>}
          {error && <HavenErrorAlert title="Request needs attention" body={error} variant="customer" />}
        </>}
      </form>}
    </Modal>
  </>;
}
