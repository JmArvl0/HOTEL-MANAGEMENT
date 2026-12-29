import Link from "next/link";
import { ArrowRight, CarTaxiFront, Plus } from "lucide-react";
import { formatStayDate } from "@/lib/format";
import { clockLabel } from "@/lib/stay-time";
import {
  FLEET_RIDE_STATUS_LABELS, TRANSPORTATION_STATUS_LABELS, isTerminalStatus, reservationTransportationHref, rideLegs,
  type CustomerTransportationRequest,
} from "@/lib/transportation-display";

export function ReservationRides({ id, trips, canArrange }: {
  id: string;
  trips: CustomerTransportationRequest[];
  canArrange?: boolean;
}) {
  const href = reservationTransportationHref(id);
  return <>
    <div className="stay-ride-heading">
      <h2>Transportation</h2>
      {canArrange && <Link prefetch={false} className="btn btn-soft" href={reservationTransportationHref(id, true)}>
        <Plus size={16} aria-hidden />Plan a ride
      </Link>}
    </div>
    {trips.length ? <div className="stay-rides">
      {trips.map(trip => (
        <Link prefetch={false} key={trip.id} className="stay-ride" href={href + "&ride=" + encodeURIComponent(trip.id)}>
          <span className="stay-ride-legs">
            {rideLegs(trip).map(leg => {
              const back = leg.kind === "return";
              const update = isTerminalStatus(trip.status) ? undefined
                : trip.rideUpdates.find(row => row.leg === (back ? "RETURN" : "OUTBOUND"));
              const state = update?.status === "IN_TRANSIT" ? "Driver on the way"
                : update ? FLEET_RIDE_STATUS_LABELS[update.status] : TRANSPORTATION_STATUS_LABELS[trip.status];
              return <span className="stay-ride-leg" key={leg.id}>
                <span className="stay-ride-time">Requested time<b>{clockLabel(leg.time)}</b>{formatStayDate(leg.date)}</span>
                <span className="stay-ride-stops"><b>{leg.from} → {leg.to}</b><span>{back && "Return · "}{state}</span></span>
              </span>;
            })}
          </span>
          <span className="stay-ride-open">View ride <ArrowRight size={16} aria-hidden /></span>
        </Link>
      ))}
    </div> : <div className="crd-activity-empty"><CarTaxiFront aria-hidden /><p>No rides for this stay.</p></div>}
  </>;
}
