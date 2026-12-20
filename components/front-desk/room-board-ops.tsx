"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { reservationPreview } from "@/lib/reservation-workspace";
import type { RackReservation, RackRoom } from "@/lib/room-rack";

export default function RoomBoardOps({ compact = false, reservations, rooms, blockedRoomIds, today, onOpenFolio, onCheckIn, error, loading, onRetry }: {
  compact?: boolean; reservations: RackReservation[]; rooms: RackRoom[]; blockedRoomIds: Set<string>; today: string;
  onOpenFolio: (id: string) => void; onCheckIn?: (id: string) => void; error: string; loading: boolean; onRetry: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const limit = compact ? 3 : 5;
  const attention = reservations.map(r => ({ r, issues: reservationPreview(r, rooms, blockedRoomIds, today) }))
    .filter(({ r, issues }) => issues.length && ((["pending", "confirmed"].includes(r.status) && r.check_in.slice(0, 10) <= today) || (r.status === "checked_in" && r.check_out.slice(0, 10) <= today)))
    .sort((a, b) => a.r.check_in.localeCompare(b.r.check_in));
  const entries = error ? <div role="alert"><p>{error}</p><button type="button" className="btn btn-soft" onClick={onRetry} disabled={loading}>Retry bookings</button></div> : loading ? <p role="status">Updating bookings…</p> : !attention.length ? <p className="ops-attention-note">No flagged stays</p> : <>
        <ul>{attention.slice(0, expanded ? undefined : limit).map(({ r, issues }) => <li key={r.id} className="ops-attention-item">
          <button type="button" onClick={() => r.status === "confirmed" && !issues.includes("Maintenance block") && !issues.includes("Room not ready") && onCheckIn ? onCheckIn(r.id) : onOpenFolio(r.id)}>
            <span><b>{r.guest_name ?? r.confirmation_number ?? r.id}</b><small>{r.room_number && `Room ${r.room_number} · `}{issues[0]}</small></span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </li>)}</ul>
        {attention.length > limit && <button type="button" className="table-action" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show less" : `View all ${attention.length}`}</button>}
      </>;
  const title = <>Needs attention {!error && !loading && attention.length > 0 && <span className="ops-attention-count">{attention.length}</span>}</>;
  if (compact && !loading && !error && !attention.length) return null;
  return <aside className="board-ops" data-compact={compact} aria-label="Needs attention">
    {compact && !error && !loading ? <details className="ops-review">
      <summary>{title}<small>Today and overdue stays</small></summary>{entries}
    </details> : <section className="data-panel ops-panel">
      <h2>{title}</h2>
      <p className="ops-attention-note">Today and overdue stays</p>
      {entries}
    </section>}
  </aside>;
}
