"use client";
import { Eye } from "lucide-react";
import { requestLabel } from "@/lib/request-options";
import { Modal } from "@/components/ui/Modal";
import type { Role } from "@/lib/types";
import GuestProfileEditor from "./guest-profile-editor";
import GuestFlagsPanel from "@/components/manager/guest-flags-panel";
import { canEditGuestProfile } from "@/lib/permissions";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { type GuestProfile, label, pesoExact } from "./manager-dashboard-shared";
 // Consolidated guest dossier: everything comes from authoritative records — no
// inferred preferences, no invented tiers. The financial summary renders only
// when the server attached one (roles allowed to see reservation financials).
export function GuestProfileModal({ profile, role, close, onViewReservation, refresh }: { profile: GuestProfile; role: Role; close: () => void; onViewReservation: (id: string) => void; refresh: () => void }) {
  const canEditProfile = canEditGuestProfile(role);
  const guest = profile.guest; const counts = profile.stayCounts; const identity = profile.stays.find(stay => stay.identity_status)?.identity_status; const active = profile.stays.filter(stay => ["pending", "confirmed", "checked_in"].includes(String(stay.status))); const past = profile.stays.filter(stay => !["pending", "confirmed", "checked_in"].includes(String(stay.status))).slice(0, 10); return <Modal isOpen onClose={close} title={label(guest.name)} description={`Guest profile · ${label(guest.loyalty_tier)} member · ${Number(guest.loyalty_points ?? 0).toLocaleString("en-PH")} pts`} size="lg" headerVariant="branded" className="approval-review-modal" footer={<><button className="btn btn-soft" onClick={close}>Close</button></>}>
    <div className="approval-review-grid">
      <section>
        <h3>Identity</h3>
        <dl>
          <div>
            <dt>Guest ID</dt>
            <dd>{label(guest.id)}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{label(guest.email)}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>{label(guest.phone)}</dd>
          </div>
          <div>
            <dt>Nationality</dt>
            <dd>{label(guest.nationality || "Not provided")}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{label(guest.address || "Not provided")}</dd>
          </div>
          <div>
            <dt>ID verification</dt>
            <dd>
              <StatusBadge status={String(identity ?? "unverified")} label={label(identity ?? "unverified")} />
            </dd>
          </div>
          <div>
            <dt>Loyalty tier</dt>
            <dd>
              <span className={`badge badge-loyalty-${String(guest.loyalty_tier ?? "silver").toLowerCase()}`}>
                {label(guest.loyalty_tier)} · {Number(guest.loyalty_points ?? 0).toLocaleString("en-PH")} pts
              </span>
            </dd>
          </div>
          <div>
            <dt>Guest since</dt>
            <dd>{label(guest.created_at)}</dd>
          </div>
        </dl>
      </section>
      {(profile.mergedAliases?.length??0)>0&&<section className="hotel-ops" aria-label="Historical guest profile aliases"><h3>Historical search aliases</h3><p>These identifiers help locate earlier records. They do not grant account access or transfer booking ownership.</p><ul className="hotel-ops-list">{profile.mergedAliases!.map((alias,index)=><li key={`${alias.id}-${alias.type}-${index}`}><strong>{label(alias.type)}</strong><span>{label(alias.value)}</span></li>)}</ul></section>}
      <section>
        <h3>Stay history</h3>
        {(profile.partyHistory?.length ?? 0) > 0 && <section className="hotel-ops"><h4>Accompanying stays</h4><p>These memberships do not transfer booking ownership or financial responsibility.</p><ul className="hotel-ops-list">{profile.partyHistory!.map(stay => <li key={stay.id}><button className="btn btn-soft" onClick={() => onViewReservation(stay.id)}>{String(stay.confirmation_number ?? stay.id)}</button><span>{String(stay.check_in)} → {String(stay.check_out)} · {String(stay.party_role)}</span></li>)}</ul></section>}
        <dl>
          <div>
            <dt>Current stay</dt>
            <dd>{counts.current}</dd>
          </div>
          <div>
            <dt>Upcoming</dt>
            <dd>{counts.upcoming}</dd>
          </div>
          <div>
            <dt>Completed stays</dt>
            <dd>{counts.completed}</dd>
          </div>
          <div>
            <dt>Cancelled</dt>
            <dd>{counts.cancelled}</dd>
          </div>
          <div>
            <dt>No-shows</dt>
            <dd>{counts.noShow}</dd>
          </div>
          <div>
            <dt>Loyalty points</dt>
            <dd>{label(guest.loyalty_points)}</dd>
          </div>
        </dl>
      </section>
    </div>
    {canEditProfile && <GuestProfileEditor key={String(guest.id)} guest={guest} onSaved={refresh} />}
    {active.length > 0 && <section className="approval-review-section">
      <h3>Current &amp; upcoming stays</h3>
      {active.map(stay => <p key={String(stay.id)}>
        <span>
          <b>{label(stay.confirmation_number || stay.id)}</b> ·{" "}
          {label(stay.room_type)} · {label(stay.check_in)} →{" "}
          {label(stay.check_out)} · {label(stay.guests)} guest
          {Number(stay.guests) !== 1 ? "s" : ""}
          {stay.room_number ? ` · Room ${label(stay.room_number)}` : ""}
        </span>
        <StatusBadge status={String(stay.status)} label={label(stay.status)} />
        <button className="table-action action-neutral" onClick={() => onViewReservation(String(stay.id))}>
          <Eye size={13} /> Open
        </button>
      </p>)}
    </section>}
    {past.length > 0 && <section className="approval-review-section">
      <h3>Past stays</h3>
      {past.map(stay => <p key={String(stay.id)}>
        <span>
          {label(stay.confirmation_number || stay.id)} ·{" "}
          {label(stay.room_type)} · {label(stay.check_in)} →{" "}
          {label(stay.check_out)}
        </span>
        <StatusBadge status={String(stay.status)} label={label(stay.status)} />
      </p>)}
    </section>}
    <section className="approval-review-section">
      <h3>Preferences</h3>
      {guest.preferences || guest.special_requests || profile.requestOptions.length > 0 ? <>
        <dl>
          {guest.preferences && <div>
            <dt>Saved preferences</dt>
            <dd>{label(guest.preferences)}</dd>
          </div>}
          {guest.special_requests && <div>
            <dt>Saved special requests</dt>
            <dd>{label(guest.special_requests)}</dd>
          </div>}
        </dl>
        {profile.requestOptions.length > 0 && <div className="detail-request-chips">
          <b>Requested across bookings:</b>
          <ul className="chip-row">
            {profile.requestOptions.map(option => <li key={option}>{requestLabel(option)}</li>)}
          </ul>
        </div>}
      </> : <p className="muted">No explicit preferences on record.</p>}
      <p className="muted">
        Only what guests explicitly saved or requested — nothing is inferred.
      </p>
    </section>
    {profile.requests.length > 0 && <section className="approval-review-section">
      <h3>Service history</h3>
      {profile.requests.slice(0, 12).map(request => <p key={String(request.id)}>
        <span>
          Request · {label(request.department)} · {label(request.request)}
        </span>
        <StatusBadge status={String(request.status)} label={label(request.status)} />
      </p>)}
      {profile.transportation.map(trip => <p key={String(trip.id)}>
        <span>
          Transport · {label(trip.service_type)} ·{" "}
          {label(trip.pickup_date)}
          {trip.pickup_time ? ` ${label(trip.pickup_time)}` : ""}
        </span>
        <StatusBadge status={String(trip.status).toLowerCase()} label={label(trip.status)} />
      </p>)}
      {profile.assignments.filter(entry => entry.released_at || String(entry.status) !== "active").slice(0, 8).map(entry => <p key={String(entry.id)}>
        <span>
          Room change · {label(entry.reason || "Room assignment")} ·{" "}
          {label(entry.check_in)} → {label(entry.check_out)}
          {entry.is_upgrade ? " · upgrade" : ""}
        </span>
        <StatusBadge status={String(entry.status)} label={label(entry.status)} />
      </p>)}
      {profile.approvals.slice(0, 8).map(request => <p key={String(request.id)}>
        <span>
          Approval · {label(request.request_type)} ·{" "}
          {label(request.reason)}
        </span>
        <StatusBadge status={String(request.status)} label={label(request.status)} />
      </p>)}
    </section>}
    {canEditProfile && <GuestFlagsPanel guestId={String(guest.id)} role={role} />}
    {profile.financialVisible && profile.financial && <section className="approval-review-section">
      <h3>Financial summary</h3>
      <dl>
        <div>
          <dt>Total billed</dt>
          <dd>{pesoExact(profile.financial.billed)}</dd>
        </div>
        <div>
          <dt>Total paid</dt>
          <dd>{pesoExact(profile.financial.paid)}</dd>
        </div>
        <div>
          <dt>Outstanding balance</dt>
          <dd>
            <b>{pesoExact(profile.financial.outstanding)}</b>
          </dd>
        </div>
      </dl>
      <p className="muted">
        Across all stays of this guest — visible to roles authorized for
        reservation financials only.
      </p>
    </section>}
  </Modal>;
}
