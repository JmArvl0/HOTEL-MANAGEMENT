"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import { CarTaxiFront, Hotel, MapPin, Users, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/Modal";
import { TransportPickupProfile } from "@/components/customer/transport-pickup-profile";
import { FleetRideSafety } from "@/components/customer/fleet-ride-safety";
import { formatHotelDateTime, formatPeso, formatStayDate } from "@/lib/format";
import { stayLabel } from "./service-stay";
import { FLEET_RIDE_STATUS_LABELS, isAssignmentVisible, isCustomerCancellable, isTerminalStatus, SERVICE_TYPE_LABELS, TRANSPORTATION_STATUS_LABELS, type CustomerTransportationRequest, type TransportationStatus } from "@/lib/transportation-display";

const formatTime = (value: string) => new Date(`2000-01-01T${value.slice(0, 5)}:00`).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });

// Journey steps shown on the stepper — terminal states render a notice instead.
const STEPS: { key: TransportationStatus; label: string }[] = [
  { key: "REQUESTED", label: "Requested" },
  { key: "REVIEWED", label: "Reviewed" },
  { key: "SCHEDULED", label: "Scheduled" },
  { key: "ASSIGNED", label: "Assigned" },
  { key: "IN_PROGRESS", label: "In progress" },
];
const TERMINAL_COPY: Record<string, string> = {
  COMPLETED: "This trip is completed.",
  CANCELLED: "This request was cancelled.",
  REJECTED: "The hotel could not accommodate this request.",
};

type FilterKey = "all" | "active" | "completed" | "closed";
const activeRide = (request: CustomerTransportationRequest) => !isTerminalStatus(request.status);

function RouteLeg({ from, to, fromHotel, caption }: { from: string; to: string; fromHotel: boolean; caption?: string }) {
  return (
    <div className="ctr-route">
      {fromHotel ? <Hotel size={14} aria-hidden="true" /> : <MapPin size={14} aria-hidden="true" />}
      <div className="ctr-route-stops">
        <b>{from}</b>
        <i aria-hidden="true" />
        <b>{to}</b>
        {caption && <small>{caption}</small>}
      </div>
      {fromHotel ? <MapPin size={14} aria-hidden="true" /> : <Hotel size={14} aria-hidden="true" />}
    </div>
  );
}

export function TransportationRequestList({ requests }: { requests: CustomerTransportationRequest[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [confirming, setConfirming] = useState<CustomerTransportationRequest | null>(null);

  const counts = {
    all: requests.length,
    active: requests.filter(activeRide).length,
    completed: requests.filter((request) => request.status === "COMPLETED").length,
    closed: requests.filter((request) => request.status === "CANCELLED" || request.status === "REJECTED").length,
  };
  const chips: { key: FilterKey; label: string }[] = [
    { key: "all", label: "All" },
    { key: "active", label: "Active" },
    { key: "completed", label: "Completed" },
    { key: "closed", label: "Cancelled & rejected" },
  ];
  const visible = requests.filter((request) =>
    filter === "all" ? true
      : filter === "active" ? activeRide(request)
        : filter === "completed" ? request.status === "COMPLETED"
          : request.status === "CANCELLED" || request.status === "REJECTED");

  async function cancel(request: CustomerTransportationRequest) {
    setBusy(request.id); setError("");
    try {
      const response = await fetchPublic(`/api/account/transportation/${request.id}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedVersion: request.version }) });
      const body = await readResponse(response);
      if (!response.ok) { setError(userMessage(body.error, "Unable to cancel this request.")); return; }
      setConfirming(null);
      router.refresh();
    } catch {
      setError("We couldn’t confirm the cancellation. Refresh this page to check your ride.");
    } finally {
      setBusy(null);
    }
  }

  if (!requests.length) return <div className="customer-empty ctr-empty"><CarTaxiFront aria-hidden="true" /><h2>No rides scheduled yet</h2><p>Your pickup, drop-off, and driver updates will appear here after you submit a request.</p></div>;

  return (
    <div className="customer-request-list-wrap ctr-list">
      <div className="ctr-filters" role="group" aria-label="Filter transportation requests">
        {chips.map((chip) => (
          <button key={chip.key} type="button" className={filter === chip.key ? "active" : ""} aria-pressed={filter === chip.key} onClick={() => setFilter(chip.key)}>
            {chip.label}<b>{counts[chip.key]}</b>
          </button>
        ))}
      </div>
      {error && <HavenErrorAlert title="Cancellation needs attention" body={error} variant="customer" />}
      <div className="customer-request-list ctr-cards">
        {visible.map((request) => {
          const terminal = isTerminalStatus(request.status);
          const currentStep = STEPS.findIndex((step) => step.key === request.status);
          return (
            <article key={request.id} className="ctr-card">
              <header className="ctr-card-header">
                <div>
                  <b>{SERVICE_TYPE_LABELS[request.service_type]}</b>
                  <small>{request.reservation ? stayLabel({ ...request.reservation, id: request.reservation_id }) : request.reservation_id}</small>
                </div>
                <div className="ctr-card-header-meta">
                  {!request.rideUpdates.length && <span className={`customer-status ${request.status.toLowerCase()}`}>
                    {isTerminalStatus(request.status) ? TRANSPORTATION_STATUS_LABELS[request.status]
                      : request.fleetDelivery === "pending" ? "Sending to Fleet"
                      : request.fleetDelivery === "attention" ? "Fleet delivery needs attention"
                      : TRANSPORTATION_STATUS_LABELS[request.status]}
                  </span>}
                  {isCustomerCancellable(request.status) && !request.fleetDispatched && (
                    <button className="btn btn-soft" disabled={busy === request.id} onClick={() => setConfirming(request)}>
                      <X size={14} />{busy === request.id ? "Cancelling…" : "Cancel"}
                    </button>
                  )}
                </div>
              </header>

              {request.service_type === "DROPOFF"
                ? <RouteLeg from={request.pickup_location} to={request.dropoff_location} fromHotel />
                : request.service_type === "PICKUP"
                  ? <RouteLeg from={request.pickup_location} to={request.dropoff_location} fromHotel={false} />
                  : <>
                      <RouteLeg from={request.pickup_location} to={request.dropoff_location} fromHotel={false} caption="Arrival" />
                      {request.return_location && <RouteLeg from={request.dropoff_location} to={request.return_location} fromHotel
                        caption={request.return_date && request.return_time ? `Return · ${formatStayDate(request.return_date)} ${formatTime(request.return_time)}` : "Return"} />}
                    </>}

              <p className="ctr-card-meta">
                <span>{formatStayDate(request.pickup_date)} · {formatTime(request.pickup_time)} Manila time</span>
                <span><Users size={12} aria-hidden="true" />{request.passenger_count} passenger{request.passenger_count !== 1 ? "s" : ""}</span>
                <time dateTime={request.created_at}>Requested {formatHotelDateTime(request.created_at)}</time>
              </p>

              {isAssignmentVisible(request.status) && (request.driver_name || request.vehicle_type) && (
                <p className="ctr-assignment"><CarTaxiFront size={14} aria-hidden="true" />{[request.driver_name, request.vehicle_type].filter(Boolean).join(" · ")}</p>
              )}
              {request.rideUpdates.map(({ leg, status }) => <p key={leg} className="ctr-note">
                <b>{leg === "RETURN" ? "Return ride" : "Outbound ride"}</b>{FLEET_RIDE_STATUS_LABELS[status]}
              </p>)}
              {request.fare_amount != null
                ? <p className="ctr-note"><b>Confirmed fare</b>{Number(request.fare_amount) === 0 ? "No charge due" : `${formatPeso(request.fare_amount)} · added to your stay folio`}</p>
                : !terminal && <p className="ctr-note"><b>Fare pending</b>Your confirmed fare will appear on your stay folio.</p>}
              {request.customer_visible_notes && <p className="ctr-note"><b>Front Desk</b>{request.customer_visible_notes}</p>}
              {request.special_instructions && <p className="ctr-note"><b>Your notes</b>{request.special_instructions}</p>}
              <TransportPickupProfile requestId={request.id} requestVersion={request.version} />
              <FleetRideSafety requestId={request.id} active={!terminal} />

              {terminal
                ? <p className={`ctr-terminal-notice customer-status ${request.status.toLowerCase()}`}>{TERMINAL_COPY[request.status]}{request.cancellation_reason ? ` ${request.cancellation_reason}` : ""}</p>
                : !request.rideUpdates.length && <ol className="crd-stepper ctr-stepper" aria-label="Request progress">
                    {STEPS.map((step, index) => (
                      <li key={step.key} data-state={index < currentStep ? "past" : index === currentStep ? "current" : "future"} aria-current={index === currentStep ? "step" : undefined}>
                        <i aria-hidden="true" />
                        <span>{step.label}</span>
                        {index < STEPS.length - 1 && <em aria-hidden="true" />}
                      </li>
                    ))}
                  </ol>}
            </article>
          );
        })}
        {!visible.length && (
          <div className="crd-activity-empty ctr-filter-empty">
            <CarTaxiFront aria-hidden="true" /><p>No rides match this filter.</p>
            <button type="button" className="btn btn-soft" onClick={() => setFilter("all")}>Show all rides</button>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!confirming}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming ? cancel(confirming) : undefined}
        title="Cancel Transportation Request"
        message="Cancel this ride request? Your hotel reservation stays confirmed."
        confirmText="Yes, cancel"
        cancelText="Keep request"
        variant="danger"
        loading={busy === confirming?.id}
      />
    </div>
  );
}
