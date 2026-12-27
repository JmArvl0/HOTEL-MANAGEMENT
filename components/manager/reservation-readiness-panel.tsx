"use client";

import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { readinessLabels, type Readiness } from "@/lib/hotel-operations";
import { useHotelResource } from "./hotel-operations-client";

type ReadinessPanelProps = {
  reservationId: string;
  mode?: "checkIn" | "checkOut";
  onResolve?: (step: number) => void;
  candidateRoom?: string;
  variant?: "default" | "review" | "desk";
  action?: ReactNode;
};

const guestBlockers = ["IDENTITY_REQUIRED", "OCCUPANT_REGISTER_REQUIRED", "PARTY_PRIMARY_REQUIRED", "PRIMARY_AGE_UNVERIFIED", "PRIMARY_UNDER_MINIMUM_AGE"];
const actionableBlockers = ["BALANCE_DUE", "ROOM_REQUIRED", "ROOM_NOT_READY", "ROOM_CONFLICT", "DEPOSIT_VERIFICATION_REQUIRED"];
const assessmentDate = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });

export default function ReservationReadinessPanel({ reservationId, mode = "checkIn", onResolve, candidateRoom, action, variant = "default" }: ReadinessPanelProps) {
  const { data, error, loading, refresh } = useHotelResource<Readiness>(`/api/staff/reservations/${encodeURIComponent(reservationId)}/readiness${candidateRoom ? `?roomId=${encodeURIComponent(candidateRoom)}` : ""}`);
  const blockers = Array.isArray(data?.[mode]) ? data[mode] : null;
  const title = `${mode === "checkIn" ? "Arrival" : "Departure"} readiness`;
  const assessedAt = data ? new Date(data.assessedAt) : null;

  const blockerRows = blockers?.map(code => {
    const isGuest = guestBlockers.includes(code);
    const isRoom = code.includes("ROOM");
    return <li key={code}>
      <span>{readinessLabels[code] ?? code.replaceAll("_", " ")}</span>
      {onResolve && (isGuest || actionableBlockers.includes(code)) && <button type="button" className="btn btn-soft" onClick={() => onResolve(isGuest ? 0 : isRoom ? 2 : 1)}>
        Review {isGuest ? "guest details" : isRoom ? "room" : "folio"}
      </button>}
    </li>;
  });

  if (variant === "desk") {
    const ready = !loading && !error && blockers?.length === 0;
    const Icon = ready ? CheckCircle2 : AlertTriangle;
    const lead = loading ? "Checking readiness…" : error || !blockers ? "Readiness unavailable"
      : ready ? mode === "checkIn" ? "Ready for check-in" : "Ready for checkout"
        : readinessLabels[blockers[0]] ?? blockers[0]?.replaceAll("_", " ");
    return <section className="stay-next" aria-label="Reservation readiness" data-ready={ready}>
      <Icon size={19} aria-hidden="true" />
      <div>
        <strong aria-live="polite">{lead}</strong>
        {error && <p role="alert">{error}</p>}
        {!loading && !error && blockers && blockers.length > 1 && <details>
          <summary>{blockers.length - 1} more to review</summary><ul>{blockerRows?.slice(1)}</ul>
        </details>}
        <button type="button" aria-label="Refresh readiness" disabled={loading} onClick={() => void refresh()}>
          <RefreshCw size={13} aria-hidden="true" />
          {assessedAt && Number.isFinite(assessedAt.getTime()) && !error
            ? "Assessed " + assessedAt.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })
            : "Refresh"}
        </button>
      </div>
      {action}
    </section>;
  }

  if (variant === "review") return <section className={`rd-readiness-card rd-readiness-review${blockers?.length ? " has-blockers" : ""}`} aria-label="Reservation readiness">
    <div className="rd-readiness-heading">
      <h3>{blockers && !blockers.length ? <CheckCircle2 size={21} aria-hidden="true" /> : <AlertTriangle size={21} aria-hidden="true" />} {title}</h3>
      {blockers && <span className="rd-readiness-count">{blockers.length ? `${blockers.length} ${blockers.length === 1 ? "item" : "items"} to review` : "Ready"}</span>}
    </div>
    <div className="rd-readiness-body">
      {loading ? <p>Checking readiness…</p>
        : error ? <p role="alert">{error}</p>
          : blockers ? blockers.length ? <ul>{blockerRows}</ul> : <p>Assessment clear. The final action checks again before committing.</p>
            : <p>Readiness assessment is unavailable.</p>}
    </div>
    <div className="rd-readiness-foot">
      {data && <small>Assessed {assessedAt && !Number.isNaN(assessedAt.getTime()) ? assessmentDate.format(assessedAt) : data.assessedAt}</small>}
      <button type="button" disabled={loading} onClick={() => void refresh()}><RefreshCw size={15} aria-hidden="true" /> Refresh</button>
    </div>
  </section>;

  return <section className="hotel-ops" aria-label="Reservation readiness">
    <h3>{title}</h3>
    {loading ? <p>Checking readiness…</p>
      : error ? <p role="alert">{error}</p>
        : blockers ? <>
          {blockers.length ? <ul>{blockerRows}</ul> : <p>Assessment clear. The final action checks again before committing.</p>}
          <small>Assessed {assessedAt?.toLocaleString()} · {data!.checkInDate} → {data!.checkOutDate}</small>
        </> : <p>Readiness assessment is unavailable.</p>}
    <button className="btn btn-soft" type="button" disabled={loading} onClick={() => void refresh()}>Refresh readiness</button>
  </section>;
}
