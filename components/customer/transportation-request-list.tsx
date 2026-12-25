"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CarTaxiFront, ChevronRight, X } from "lucide-react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { ConfirmDialog } from "@/components/ui/Modal";
import { RideTracker } from "@/components/customer/ride-tracker";
import { TransportPickupProfile } from "@/components/customer/transport-pickup-profile";
import { formatStayDate } from "@/lib/format";
import type { Point } from "@/lib/ride-map";
import { hotelInstant, isRideOver, RIDE_STEPS, rideLegKeys, rideStage, type RideLegKey, type RideProgress } from "@/lib/ride-progress";
import { stayLabel } from "./service-stay";
import { isCustomerCancellable, SERVICE_TYPE_LABELS, type CustomerTransportationRequest } from "@/lib/transportation-display";
import { SideRoute } from "@/components/ui/modal-parts";

const formatTime = (value: string) => new Date(`2000-01-01T${value.slice(0, 5)}:00`).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });

type FilterKey = "all" | "active" | "completed" | "closed";
const stagesOf = (request: CustomerTransportationRequest) => rideLegKeys(request.service_type).map(leg => rideStage(request, leg));

/** Fleet can finish a ride before the hotel's own record closes, so the group follows the legs. */
export function rideGroup(request: CustomerTransportationRequest): Exclude<FilterKey, "all"> {
  const stages = stagesOf(request);
  if (stages.some(stage => !isRideOver(stage))) return "active";
  return stages.includes("completed") ? "completed" : "closed";
}
/** The leg the guest needs next: the first one that is not finished. */
export function currentLeg(request: CustomerTransportationRequest): RideLegKey {
  const legs = rideLegKeys(request.service_type);
  return legs.find(leg => !isRideOver(rideStage(request, leg))) ?? legs[legs.length - 1];
}
const legTime = (request: CustomerTransportationRequest, leg: RideLegKey) => leg === "RETURN"
  ? hotelInstant(request.return_date, request.return_time) : hotelInstant(request.pickup_date, request.pickup_time);
const stageLabel = (request: CustomerTransportationRequest) => {
  const stage = rideStage(request, currentLeg(request));
  return stage === "declined" ? "Declined" : stage === "cancelled" ? "Cancelled" : RIDE_STEPS.find(step => step.stage === stage)!.label;
};

export function TransportationRequestList({ requests, progress = {}, hotel = null, guestName = "", initialRide }: {
  requests: CustomerTransportationRequest[]; progress?: Record<string, RideProgress>; hotel?: Point | null; guestName?: string; initialRide?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [confirming, setConfirming] = useState<CustomerTransportationRequest | null>(null);
  const [picked, setPicked] = useState<{ id: string; leg?: RideLegKey } | null>(initialRide ? { id: initialRide } : null);

  const next = requests.filter(request => rideGroup(request) === "active")
    .sort((a, b) => (legTime(a, currentLeg(a)) ?? Infinity) - (legTime(b, currentLeg(b)) ?? Infinity))[0];
  const shown = requests.find(request => request.id === picked?.id) ?? next ?? requests[0];
  const chips: { key: FilterKey; label: string }[] = [
    { key: "all", label: "All" },
    { key: "active", label: "Active" },
    { key: "completed", label: "Completed" },
    { key: "closed", label: "Cancelled & rejected" },
  ];
  const inFilter = (key: FilterKey) => key === "all" ? requests : requests.filter(request => rideGroup(request) === key);
  const visible = inFilter(filter);

  function refreshRide() {
    router.refresh();
    // The notice is written right after Fleet's update is saved.
    window.setTimeout(() => window.dispatchEvent(new Event("haven-notifications-changed")), 1500);
  }
  function choose(id: string) {
    setPicked({ id });
    requestAnimationFrame(() => document.getElementById("ride-detail")?.scrollIntoView({ block: "start" }));
  }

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

  if (!shown) return <div className="customer-empty ctr-empty"><CarTaxiFront aria-hidden="true" /><h2>No rides scheduled yet</h2><p>Your pickup, drop-off, and driver updates will appear here after you submit a request.</p></div>;

  const legs = rideLegKeys(shown.service_type);
  const leg = picked?.id === shown.id && picked.leg ? picked.leg : currentLeg(shown);
  const cancellable = isCustomerCancellable(shown.status) && !shown.fleetDispatched;

  return (
    <div className="ride-board">
      {error && <HavenErrorAlert title="Cancellation needs attention" body={error} variant="customer" />}
      <div id="ride-detail" className="ride-detail">
        {legs.length > 1 && <div className="rt-legs" role="group" aria-label="Choose a ride">
          {legs.map(key => <button key={key} type="button" aria-pressed={key === leg} onClick={() => setPicked({ id: shown.id, leg: key })}>
            {key === "RETURN" ? "Return ride" : "Outbound ride"}</button>)}
        </div>}
        <RideTracker key={`${shown.id}:${leg}`} request={shown} progress={progress[shown.id]} leg={leg} hotel={hotel} guestName={guestName} onChange={refreshRide} />
        {(shown.customer_visible_notes || shown.special_instructions) && <dl className="rt-facts rt-notes">
          {shown.customer_visible_notes && <div><dt>Front Desk</dt><dd>{shown.customer_visible_notes}</dd></div>}
          {shown.special_instructions && <div><dt>Your notes</dt><dd>{shown.special_instructions}</dd></div>}
        </dl>}
        <div className="rt-manage">
          <TransportPickupProfile requestId={shown.id} requestVersion={shown.version} />
          {cancellable && <button type="button" className="btn btn-soft" disabled={busy === shown.id} onClick={() => setConfirming(shown)}>
            <X size={16} aria-hidden="true" />{busy === shown.id ? "Cancelling…" : "Cancel ride"}</button>}
        </div>
      </div>

      <section className="ride-history" aria-labelledby="ride-history">
        <h2 className="guest-history-title" id="ride-history">Your rides</h2>
        {requests.length > 1 && <div className="ctr-filters" role="group" aria-label="Filter transportation requests">
          {chips.map(chip => <button key={chip.key} type="button" className={filter === chip.key ? "active" : ""} aria-pressed={filter === chip.key} onClick={() => setFilter(chip.key)}>
            {chip.label}<b>{inFilter(chip.key).length}</b></button>)}
        </div>}
        <ul>
          {visible.map(request => <li key={request.id}>
            <button type="button" aria-pressed={request.id === shown.id} onClick={() => choose(request.id)}>
              <span><b>{formatStayDate(request.pickup_date)}</b><small>{formatTime(request.pickup_time)}</small></span>
              <span><b>{SERVICE_TYPE_LABELS[request.service_type]}</b><small>{request.reservation ? stayLabel({ ...request.reservation, id: request.reservation_id }) : request.reservation_id}</small></span>
              <span className="ride-state" data-group={rideGroup(request)}>{stageLabel(request)}</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </li>)}
        </ul>
        {!visible.length && <div className="crd-activity-empty ctr-filter-empty">
          <CarTaxiFront aria-hidden="true" /><p>No rides match this filter.</p>
          <button type="button" className="btn btn-soft" onClick={() => setFilter("all")}>Show all rides</button>
        </div>}
      </section>

      <ConfirmDialog
        isOpen={!!confirming}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming ? cancel(confirming) : undefined}
        title="Cancel this ride?"
        message="Your hotel reservation stays confirmed."
        aside={confirming && <>
          <h3>The ride you are cancelling</h3>
          <SideRoute stops={[{ place: confirming.pickup_location, note: `${formatStayDate(confirming.pickup_date)}, ${formatTime(confirming.pickup_time)}` }, { place: confirming.dropoff_location, note: "Drop-off" }]} />
        </>}
        confirmText="Cancel ride"
        cancelText="Keep ride"
        variant="danger"
        loading={busy === confirming?.id}
      />
    </div>
  );
}
