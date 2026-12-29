import { useState, type ReactNode } from "react";
import { CarFront, ChevronRight, CircleAlert, CircleDot, Map, MapPin, Users } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { HOTEL_TIME_ZONE } from "@/lib/format";
import { isRideOver, rideStage, type RideLegKey } from "@/lib/ride-progress";
import { rideLegs, type CustomerTransportationRequest, type RideLeg } from "@/lib/transportation-display";

// The hotel timezone is independent of the guest’s device timezone.
const clock = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: HOTEL_TIME_ZONE });
const date = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: HOTEL_TIME_ZONE });

export function RideTime({ pickup, label }: { pickup: number | null; label?: string }) {
  if (pickup === null || !Number.isFinite(pickup)) return <span>Time pending</span>;
  return (
    <time className="rp-time" dateTime={new Date(pickup).toISOString()}>
      <strong>{clock.format(pickup)}</strong>
      <span>{label && <b>{label}</b>}{date.format(pickup)}</span>
    </time>
  );
}

function Stops({ trip }: { trip: RideLeg }) {
  return (
    <dl className="rp-stops">
      <div><dt><CircleDot size={18} aria-hidden="true" /><span>From</span></dt><dd>{trip.from}</dd></div>
      <div><dt><MapPin size={20} aria-hidden="true" /><span>To</span></dt><dd>{trip.to}</dd></div>
    </dl>
  );
}

export function rideLabel(trip: RideLeg, roundTrip: boolean) {
  if (roundTrip) return trip.kind === "return" ? "Return ride" : "Outbound ride";
  const pickup = trip.kind === "pickup";
  const airport = /\b(airport|naia|ninoy aquino)\b/i.test(pickup ? trip.from : trip.to);
  if (airport) return pickup ? "Airport pickup" : "Airport drop-off";
  return pickup ? "To the hotel" : "From the hotel";
}

type RidePassProps = {
  request: CustomerTransportationRequest;
  leg: RideLegKey;
  pickup: number | null;
  confirmed: boolean;
  title: string;
  text: string;
  attention?: boolean;
  driver?: string | null;
  vehicle?: string | null;
  plate?: string | null;
  map: ReactNode;
  actions: ReactNode;
  details: ReactNode;
  children: ReactNode;
};

export function RidePass({
  request, leg, pickup, confirmed, title, text, attention, driver, vehicle, plate, map, actions, details, children,
}: RidePassProps) {
  const [view, setView] = useState<"map" | "details" | null>(null);
  const trips = rideLegs(request);
  const trip = trips[leg === "RETURN" ? 1 : 0] ?? trips[0];
  const label = rideLabel(trip, request.service_type === "ROUND_TRIP");
  const stage = rideStage(request, leg);
  const assigned = !isRideOver(stage) && Boolean(driver || vehicle || plate);
  const reference = request.reservation?.confirmation_number;
  const titleId = `ride-${request.id}`;

  return (
    <div className="rp-pass">
      <div className="rp-ticket">
        <div className="rp-itinerary">
          <div className="rp-ticket-top">
            <span><CarFront size={19} aria-hidden="true" />{label}</span>
            <div role="status">
              <h2 id={titleId} data-alert={!!attention}>
                {attention && <CircleAlert size={16} aria-hidden="true" />}
                {title}
              </h2>
            </div>
          </div>
          <RideTime pickup={pickup} label={confirmed ? "Confirmed pickup" : "Requested pickup"} />
          <Stops trip={trip} />
          <div className="rp-ticket-bottom">
            <span><Users size={17} aria-hidden="true" />{request.passenger_count} {request.passenger_count === 1 ? "passenger" : "passengers"}</span>
            {reference && <span>{reference}</span>}
          </div>
        </div>
        <div className="rp-stub">
          <div className="rp-stub-head">
            <h3>{assigned ? "Your driver" : "Your ride"}</h3>
            {map && (
              <button type="button" aria-haspopup="dialog" className="rp-map-button" onClick={() => setView("map")}>
                <Map size={17} aria-hidden="true" />Route map
              </button>
            )}
          </div>
          <RideIllustration />
          {assigned && (
            <div className="rp-vehicle">
              <div>{driver && <strong>{driver}</strong>}{vehicle && <span>{vehicle}</span>}</div>
              {plate && <b aria-label={`Plate number ${plate}`}>{plate}</b>}
            </div>
          )}
          <p className="rp-instruction" data-alert={!!attention}>{text}</p>
          <div className="rp-actions">
            {actions}
            <button type="button" className="btn btn-soft rp-details" aria-haspopup="dialog" onClick={() => setView("details")}>
              Ride details<ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      {children}
      {view === "map" && map && (
        <Modal isOpen title="Route map" description="Planned stops only. Live location is provided by Fleet."
          size="lg" className="rp-map-modal" onClose={() => setView(null)} focusableBody>
          <div className="rp-map-panel">
            {map}
            <Stops trip={trip} />
          </div>
        </Modal>
      )}
      {view === "details" && (
        <Modal isOpen title="Ride details" description={label} className="rp-details-modal"
          onClose={() => setView(null)} focusableBody>
          <div className="rp-detail-body">{details}</div>
        </Modal>
      )}
    </div>
  );
}

/** Decorative transport motif. Only the provider’s description and plate identify the car. */
export function RideIllustration() {
  return (
    <svg viewBox="0 0 460 176" className="rp-car" fill="none" aria-hidden="true">
      <ellipse cx="233" cy="147" rx="211" ry="12" fill="#071524" opacity=".17" />
      <path d="M25 103C32 85 58 76 110 71L165 35Q181 24 216 24H266Q295 25 322 45L357 68L414 76Q429 78 432 95L438 117Q439 130 425 133L384 136L67 135L17 126Q12 117 25 103Z" fill="#c5d3df" stroke="#384f65" strokeWidth="2" />
      <path d="M113 71L165 35Q181 24 216 24H266Q295 25 322 45L358 68Z" fill="#eef4f9" />
      <path d="M24 104Q101 85 211 86L428 82L423 95H163L95 100L57 113L17 117Z" fill="#e8f0f7" />
      <path d="M166 41Q182 31 212 31H226L220 68L127 71ZM234 31H266Q286 31 308 45L335 65L231 68Z" fill="#243e57" />
      <path d="M168 41Q190 31 210 31L177 69L128 71ZM258 31H270L238 68H231L232 55Z" fill="#7693ab" opacity=".58" />
      <path d="M129 71L146 80L338 73L357 68L324 46L346 66L125 72Z" fill="#f9fcff" />
      <path d="M130 72Q105 83 148 130M225 71L226 125M329 69L315 92L297 127M87 103L290 99M186 131L311 130" stroke="#71869b" strokeWidth="1.5" />
      <path d="M156 78L162 65Q159 59 149 60L133 64Q126 71 142 73Z" fill="#98aebf" stroke="#364e61" />
      <path d="M137 130L159 118L301 110L296 127H141L101 131M391 107L427 101L435 123L408 129Z" fill="#91a6b8" />
      <path d="M201 80h13m72-1h13" stroke="#607589" strokeWidth="4" strokeLinecap="round" />
      <path d="M27 100L63 94L76 81L38 87ZM150 125L295 123L292 126H151Z" fill="#fffdf7" />
      <path d="M431 93L410 90L397 78L425 82Z" fill="#c3464d" /><path d="M21 112L48 110L41 121H17ZM390 126H437L425 134H386ZM136 130H306V136H137Z" fill="#283e52" />
      {[94, 350].map(x => (
        <g key={x} transform={`translate(${x} 121)`}>
          <circle r="37" fill="#5d7181" />
          <circle r="33" fill="#162333" />
          <circle r="22" fill="#cdd8e1" stroke="#788e9e" strokeWidth="3" />
          {[0, 60, 120, 180, 240, 300].map(angle => (
            <path key={angle} transform={`rotate(${angle})`} d="M-5-17H5L2-7H-2Z" fill="#607584" />
          ))}
          <circle r="6" fill="#2b4259" />
        </g>
      ))}
    </svg>
  );
}
