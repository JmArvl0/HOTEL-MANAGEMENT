"use client";
import { RepairFields, repairPayload, type RepairDraft } from "@/components/maintenance/repair-fields";
import { FormFieldError, formFieldProps } from "@/components/ui/form-field-errors";
import { FormEvent, useId, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import { Bed, CalendarPlus, Clock, ConciergeBell, DoorOpen, Droplets, Layers, Send, Brush, Wrench, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { SideTicket } from "@/components/ui/modal-parts";
import { RequestQuantity } from "./request-quantity";
import { initialServiceStay, ServiceStayField, ServiceSubmitted, type ServiceStay } from "./service-stay";
import { useServiceSheet } from "./use-service-sheet";
import type { RequestOption } from "@/lib/request-options";

// Catalog keys stay manager-controlled. Unknown services use a neutral bell.
const serviceIcons: Record<string, LucideIcon> = {
  extra_towels: Layers, extra_pillows: Bed, toiletries: Droplets,
  housekeeping: Brush, maintenance: Wrench, room_change: DoorOpen,
  stay_extension: CalendarPlus, late_check_out: Clock,
};

const maxDescriptionLength = 500;
const countedItems = new Set(["extra_towels", "extra_pillows"]);

export function GuestRequestForm({ reservations, options, openInitially = false }: {
  reservations: ServiceStay[];
  options: RequestOption[];
  openInitially?: boolean;
}) {
  const router = useRouter();
  const formId = useId();
  const { open, setOpen, loading, fields, error, warning, clearErrors, showFields, send } =
    useServiceSheet(openInitially, "/api/account/requests");
  const [stayId, setStayId] = useState(() => initialServiceStay(reservations));
  const stay = reservations.find(item => item.id === stayId);
  const [selected, setSelected] = useState<string[]>([]);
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
    if (countedItems.has(value)) setCounts(prev => ({ ...prev, [value]: 1 }));
    setSelected((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stay || (maintenance && repair.busy)) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const requestedCheckOut = String(form.get("requestedCheckOut") ?? "");
    const payload = {
      ...(maintenance?{repair:repairPayload(repair,note)}:{}),
      reservationId: String(form.get("reservationId")),
      requestTypes: form.getAll("requestType").map(String),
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

  if (!reservations.length) return <p className="customer-empty-note">A confirmed or current reservation is required before submitting a guest request.</p>;
  if (!options.length) return <p className="customer-empty-note">Please contact Front Desk for service. Online requests are currently unavailable.</p>;
  return <>
    <section className="cgr-request-invitation">
      <span className="cgr-invitation-icon"><ConciergeBell size={22} aria-hidden="true" /></span>
      <div>
        <h2>Services for your stay</h2>
        <p>Choose multiple services in one request. Front Desk reviews each submission.</p>
      </div>
      <button type="button" className="btn btn-accent" onClick={() => setOpen(true)}><ConciergeBell size={15} aria-hidden="true" />Make a request</button>
    </section>
    <Modal isOpen={open} onClose={close} title={submitted ? "Request submitted" : "Make a request"}
      description={submitted ? undefined : "Select one or more services. Front Desk will review them together."}
      size="xl" className="customer-guest-request-dialog guest-task-panel"
      closeOnOverlayClick={!loading} closeOnEscape={!loading} showCloseButton={!loading}
      aside={!submitted && <div className="modal-stack" aria-live="polite">
        <h3>What Front Desk will see</h3>
        <SideTicket to="Front Desk" level={asked.length ? `${asked.length} ${asked.length === 1 ? "service" : "services"}` : undefined} tone="ok" empty="Choose what you need"
          text={asked.map(({ label, value }) => countedItems.has(value) ? `${label} × ${counts[value] ?? 1}` : label).join(", ")} from={note.trim() || undefined} />
      </div>}
      footer={<div className="cgr-modal-actions">{submitted ? <>
        <button type="button" className="btn btn-soft" onClick={() => setSubmitted(null)}>Submit another request</button>
        <button type="button" className="btn btn-accent" onClick={viewHistory}>View request history</button>
      </> : <>
        <button type="button" className="btn btn-soft" onClick={close} disabled={loading}>Cancel</button>
        <button type="submit" form={formId} className="btn btn-accent" disabled={loading || !stay || !selected.length || (maintenance && repair.busy)}>
          <Send size={15} aria-hidden="true" />{loading ? "Submitting…" : "Submit request"}
        </button>
      </>}</div>}>
      {submitted ? <ServiceSubmitted stay={submitted} title="Submitted — Front Desk will review"
        detail={warning || "Follow the status of each service in your request history."} />
      : <form id={formId} className="customer-request-form wide cgr-form" onSubmit={submit} inert={loading}>
        <ServiceStayField stays={reservations} selected={stay} onChange={event => {
          setStayId(event.target.value);
          clearErrors();
        }} />
        <fieldset className="customer-request-options"><legend>What can we help with?</legend><FormFieldError errors={fields} field="requestTypes" prefix="request" />
          <div className="request-options-list">{options.map((option) => {
            const Icon = Object.hasOwn(serviceIcons, option.value) ? serviceIcons[option.value] : ConciergeBell;
            return (
              <div key={option.value} className="service-choice">
                <label className="request-option">
                  <Icon size={18} aria-hidden="true" />
                  <span>{option.label}</span>
                  <input type="checkbox" name="requestType" value={option.value} checked={selected.includes(option.value)} onChange={() => toggle(option.value)} />
                </label>
                {selected.includes(option.value) && countedItems.has(option.value) &&
                  <RequestQuantity label={option.label} value={counts[option.value] ?? 1}
                    onChange={value => setCounts(prev => ({ ...prev, [option.value]: value }))} />}
              </div>
            );
          })}</div>
        </fieldset>
        {selected.includes("stay_extension") && <label>Requested new check-out<input name="requestedCheckOut" type="date" required {...formFieldProps(fields, "requestedCheckOut", "request")} /><FormFieldError errors={fields} field="requestedCheckOut" prefix="request" /></label>}
        {maintenance ? <RepairFields draft={repair} setDraft={setRepair} issue={note} setIssue={setNote} role="guest" disabled={loading}>
          <label>What needs attention?<textarea name="description" rows={3} value={note} onChange={e=>setNote(e.target.value)} maxLength={noteLimit} placeholder="Describe the issue or add instructions" {...formFieldProps(fields,"description","request")}/><FormFieldError errors={fields} field="description" prefix="request"/></label>
        </RepairFields> : <label>Details <small className="customer-data-note">Optional · Applies to all selected services.</small><textarea name="description" rows={4} value={note} onChange={event => setNote(event.target.value)} maxLength={noteLimit} placeholder="Add delivery instructions or a preferred time." {...formFieldProps(fields, "description", "request")} /><FormFieldError errors={fields} field="description" prefix="request" /></label>}
        {error && <HavenErrorAlert title="Request needs attention" body={error} variant="customer" />}
      </form>}
    </Modal>
  </>;
}
