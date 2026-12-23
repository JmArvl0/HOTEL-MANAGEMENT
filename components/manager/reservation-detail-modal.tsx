"use client";
import { HavenErrorAlert } from "@/components/ui/haven-error-alert";
import { AmenitySnapshot } from "@/components/booking/amenity-snapshot";
import { useId, useState, useRef } from "react";
import { BedDouble, Bell, CalendarCheck, CarTaxiFront, ChevronDown, CircleDollarSign, ClipboardCheck, DoorClosed, Eye, FileText, ReceiptText, Scale, Users, Wallet, CheckCircle2 } from "lucide-react";
import { FolioSummary, deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { RoomsBookedTogether } from "@/components/front-desk/rooms-booked-together";
import { FolioLedger } from "@/components/front-desk/folio-ledger";
import { RoomNights } from "@/components/folios/room-nights";
import { requestLabel } from "@/lib/request-options";
import { parseFrozenRates } from "@/lib/rate-plans";
import { bookedPromo } from "@/lib/promo-codes";
import { formatPaymentSubmittedAt } from "@/lib/payment-display";
import { Modal } from "@/components/ui/Modal";
import type { StayTimeKind } from "@/lib/stay-time";
import type { RecordItem } from "@/lib/types";
import ReservationPartyPanel from "@/components/manager/reservation-party-panel";
import ReservationReadinessPanel from "@/components/manager/reservation-readiness-panel";
import ReservationActivity from "./reservation-activity";
import { HotelPdfDownload } from "@/components/ui/hotel-pdf-download";
import { ReservationDnrOverridePanel } from "@/components/manager/guest-flags-panel";
import HotelFeePicker from "@/components/manager/hotel-fee-picker";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { type ReservationDetail, label, fmtStamp, fmtDate, peso, pesoExact } from "./manager-dashboard-shared";
 // Compact read-only lifecycle: every stage shows a real timestamp or an
// explicit "Pending"/"Upcoming" — nothing is fabricated. "Reservation
// Confirmed" has no column in the reservations table, so it is status-gated
// only. Deposit timestamps come from the payments history, room assignment
// from reservation_room_assignments, turnover from the checkout_cleaning task.
export function ReservationLifecycle({ detail }: { detail: ReservationDetail; }) {
  const reservation = detail.reservation; const status = String(reservation.status); const deposit = detail.payments.filter(payment => payment.purpose === "reservation_deposit")[0]; const depositSubmitted = deposit?.submitted_at; const depositVerified = detail.payments.find(payment => payment.purpose === "reservation_deposit" && payment.status === "paid")?.verified_at; const assignment = detail.assignments.find(entry => !entry.released_at && entry.status === "active") ?? detail.assignments[0]; const turnover = detail.turnover; const reached = status === "checked_in" || status === "checked_out"; const stamp = (value: unknown) => { const raw = String(value ?? ""); return /^\d{4}/.test(raw) ? raw : undefined; }; const stages: [string, string | undefined, boolean][] = [["Booking created", stamp(reservation.created_at), true], ["Deposit submitted", stamp(depositSubmitted), Boolean(depositSubmitted)], ["Deposit verified", stamp(depositVerified), Boolean(depositVerified)], ["Confirmed", undefined, ["confirmed", "checked_in", "checked_out"].includes(status)], ["Room assigned", stamp(assignment?.assigned_at), Boolean(assignment)], ["Checked in", stamp(reservation.checked_in_at), reached], ["In house", undefined, status === "checked_in" || status === "checked_out"], ["Checked out", stamp(reservation.checked_out_at), status === "checked_out"], ["Room turnover", stamp(turnover?.completed_at), Boolean(turnover)]]; return <div className="mr-lifecycle" aria-label="Reservation lifecycle">
    {stages.map(([name, stamp, done]) => <span key={name} className={`mr-lifecycle-step${done ? " done" : ""}`} title={stamp ? `${label(name)}: ${fmtStamp(stamp)}` : `${label(name)}: not yet reached`}>
      <i />
      <b>{label(name)}</b>
      <small>
        {stamp ? fmtStamp(stamp) : done ? "Recorded" : "Pending"}
      </small>
    </span>)}
  </div>;
} export function ReservationDetailModal({ sheet, initialPayments, justCreated, justDeparted, detail, refresh, close, checkIn, closeReservation, collectPayment, openRoom, collectGroup, cancelGroup, postCharge, assignRoom, changeRoom, extendStay, stayTime, updateGuest, routeRequest, checkOut, recoverTurnover, canRecoverTurnover, reverseCharge, recordAdjustment, generateDocument, canFinancial, canManage, canSetDnd, canAdjust, canIssueDocument, oversight, canViewTransportation, onReviewException, viewGuestProfile, onViewRoom }: { sheet: boolean; initialPayments: boolean; justCreated?: boolean; justDeparted: boolean; detail: ReservationDetail; refresh: () => void; close: () => void; checkIn: (item: RecordItem) => void; closeReservation: (status: "cancelled" | "no_show") => void; collectPayment: (item: RecordItem) => void; openRoom?: (id: string) => void; collectGroup?: () => void; cancelGroup?: () => void; postCharge: (item: RecordItem) => void; assignRoom: (item: RecordItem) => Promise<string | undefined>; changeRoom: (item: RecordItem) => Promise<string | null | undefined>; extendStay: (item: RecordItem) => void; stayTime: (item: RecordItem, kind: StayTimeKind) => void; updateGuest: (item: RecordItem) => void; routeRequest: (item: RecordItem) => void; checkOut: (item: RecordItem) => void; recoverTurnover: (item: RecordItem) => void; canRecoverTurnover: boolean; reverseCharge: (item: RecordItem) => void; recordAdjustment: (reservationId: string) => void; generateDocument: (payload: { documentType: "receipt"; paymentId: string; } | { documentType: "folio"; reservationId: string; }) => void; canFinancial: boolean; canManage: boolean; canSetDnd: boolean; canAdjust: boolean; canIssueDocument: boolean; oversight?: boolean; canViewTransportation?: boolean; onReviewException?: (item: RecordItem) => void; viewGuestProfile?: (id: string) => void; onViewRoom?: (room: RecordItem) => void; }) {
  const [roomConflict, setRoomConflict] = useState<string>();
  const reservation = detail.reservation; const active = ["pending", "confirmed"].includes(String(reservation.status)); const confirmed = reservation.status === "confirmed"; const inHouse = reservation.status === "checked_in"; const balance = folioAmount(detail.invoice?.balance) ?? NaN;
  const checkoutFolio = reservation.status === "checked_out" && detail.documents.find(document =>
    document.document_type === "folio" && (!document.folio_stage || document.folio_stage === "checkout") &&
    (!reservation.checked_out_at || Date.parse(String(document.created_at)) >= Date.parse(String(reservation.checked_out_at)))
  );
  // Booking request chips remain available before operational request rows are created.
  const requestOptions = (Array.isArray(reservation.request_options) ? reservation.request_options : []).map(String); // Frozen nightly rates (rate plans) — uniform stays show one rate, mixed-rate
  // stays show each night. Legacy rows have none and fall back to the total.
  const frozenNightly = parseFrozenRates(reservation.nightly_rates);
  const promo = bookedPromo(reservation);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const arrivalToday = String(reservation.check_in) === today && ["confirmed", "checked_in"].includes(String(reservation.status));
  const departureToday = String(reservation.check_out) === today && ["confirmed", "checked_in"].includes(String(reservation.status));
  const checkInDate = String(reservation.check_in ?? "");
  const checkOutDate = String(reservation.check_out ?? "");
  const datedStay = /^\d{4}-\d{2}-\d{2}/.test(checkInDate) && /^\d{4}-\d{2}-\d{2}/.test(checkOutDate);
  const stayRange = !datedStay ? `${label(reservation.check_in)} – ${label(reservation.check_out)}`
    : checkInDate.slice(0, 7) === checkOutDate.slice(0, 7) ? `${fmtDate(checkInDate)}–${Number(checkOutDate.slice(8, 10))}, ${checkOutDate.slice(0, 4)}`
    : checkInDate.slice(0, 4) === checkOutDate.slice(0, 4) ? `${fmtDate(checkInDate)} – ${fmtDate(checkOutDate)}, ${checkOutDate.slice(0, 4)}`
    : `${fmtDate(checkInDate)}, ${checkInDate.slice(0, 4)} – ${fmtDate(checkOutDate)}, ${checkOutDate.slice(0, 4)}`;
  const [activeTab, setActiveTab] = useState<"overview" | "payments" | "requests" | "history">(initialPayments ? "payments" : "overview");
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsToggle = useRef<HTMLButtonElement>(null);
  const tabId = useId();
  const canCollect = canFinancial && (inHouse || detail.canCollectDepartureBalance) && balance > 0;
  const primaryCollection = canManage && activeTab === "payments" && canCollect;
  const closeTools = () => { setToolsOpen(false); toolsToggle.current?.focus(); };
  const tabs = ["overview", "payments", "requests", "history"] as const;
  const hasTools = Boolean((viewGuestProfile && reservation.guest_id) || (canManage && (confirmed || inHouse)) || (canCollect && !primaryCollection) || (canRecoverTurnover && reservation.status === "checked_out" && (!detail.turnover || detail.turnover.status === "cancelled")) || (canAdjust && detail.invoice) || (canIssueDocument && detail.invoice) || (canFinancial && checkoutFolio));
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(tabs[next]);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  };
  const reference = label(reservation.confirmation_number || reservation.id);
  const source = `${label(reservation.source)} reservation`;
  return <Modal isOpen onClose={toolsOpen ? closeTools : close}
    title={canManage ? String(reservation.guest_name || "Guest") : reference}
    titleSuffix={<span className="rd-header-status"><StatusBadge status={String(reservation.status)} label={label(reservation.status)} /></span>}
    description={canManage ? `${reference} · ${source}` : source}
    headerBrand={canManage && <div className="arrival-stay">
      <strong>{reservation.room_number ? `Room ${reservation.room_number}` : "Room unassigned"} · {label(reservation.room_type)}</strong>
      <span>{stayRange} · {label(reservation.guests)} {Number(reservation.guests) === 1 ? "guest" : "guests"}</span>
      {(arrivalToday || departureToday) && <span className="desk-today">{arrivalToday ? "Arrival today" : "Departure today"}</span>}
    </div>}
    size="xl" headerVariant="branded" className={`reservation-detail-modal${canManage ? " desk-reservation" : ""}${sheet ? " room-dossier-sheet" : ""}`} footer={<div className="room-action-footer">
    {roomConflict && <HavenErrorAlert title={roomConflict} />}
    <div className="reservation-detail-actions">
    {hasTools && <div className="rd-footer-tools" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setToolsOpen(false);
    }}>
      <button ref={toolsToggle} type="button" className="btn btn-soft rd-tools-toggle" aria-expanded={toolsOpen}
        aria-controls={`${tabId}-tools`} onClick={() => setToolsOpen(open => !open)}>Reservation tools <ChevronDown size={15} aria-hidden="true" /></button>
      {toolsOpen && <div id={`${tabId}-tools`} className="rd-tools-actions" onClick={event => {
        if ((event.target as HTMLElement).closest("button")) closeTools();
      }}>
        <section aria-label="Guest"><strong>Guest</strong>
          {viewGuestProfile && reservation.guest_id && <button type="button" className="btn btn-soft" onClick={() => viewGuestProfile(String(reservation.guest_id))}>Guest profile</button>}
          {canManage && ["confirmed", "checked_in"].includes(String(reservation.status)) && <button type="button" className="btn btn-soft" onClick={() => updateGuest(reservation)}>Update guest details</button>}
          {canManage && ["confirmed", "checked_in"].includes(String(reservation.status)) && <button type="button" className="btn btn-soft" onClick={() => routeRequest(reservation)}>Route request</button>}
        </section>
        <section aria-label="Stay"><strong>Stay</strong>
          {canManage && confirmed && <button type="button" className="btn btn-soft" onClick={async () => { setRoomConflict(undefined); setRoomConflict(await assignRoom(reservation)); }}>{reservation.room_number ? "Reassign room" : "Pre-assign room"}</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={async () => { const conflict = await changeRoom(reservation); if (conflict !== null) setRoomConflict(conflict); }}>{roomConflict ? "Refresh eligible rooms" : "Change room"}</button>}
          {canManage && confirmed && <button type="button" className="btn btn-soft" onClick={() => stayTime(reservation, "early_check_in")}>Early check-in</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => stayTime(reservation, "late_checkout")}>Late checkout</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => extendStay(reservation)}>Extend stay</button>}
          {canRecoverTurnover && reservation.status === "checked_out" && (!detail.turnover || detail.turnover.status === "cancelled") && <button type="button" className="btn btn-soft" title="This departure has no active housekeeping turnover." onClick={() => recoverTurnover(reservation)}>Create room turnover</button>}
          {canManage && confirmed && <button type="button" className="btn btn-soft" onClick={() => closeReservation("no_show")}>Mark no-show</button>}
        </section>
        <section aria-label="Billing"><strong>Billing</strong>
          {canCollect && !primaryCollection && <button type="button" className="btn btn-soft" onClick={() => collectPayment(reservation)}>Collect payment</button>}
          {canAdjust && !canFinancial && ["confirmed", "checked_in"].includes(String(reservation.status)) && detail.invoice && <button type="button" className="btn btn-soft" onClick={() => collectPayment(reservation)}>Accept overpayment</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => postCharge(reservation)}>Post charge</button>}
          {canAdjust && detail.invoice && <button type="button" className="btn btn-soft" onClick={() => recordAdjustment(String(reservation.id))}>Adjust folio</button>}
          {canIssueDocument && detail.invoice && <button type="button" className="btn btn-soft" onClick={() => generateDocument({ documentType: "folio", reservationId: String(reservation.id) })}>{checkoutFolio ? "Issue updated folio" : reservation.status === "checked_out" && balance === 0 ? "Issue checkout folio" : "Folio statement"}</button>}
          {canFinancial && checkoutFolio && <HotelPdfDownload kind="checkout-folio" id={String(reservation.id)} label="Download checkout folio" className="btn btn-soft" />}
        </section>
      </div>}
    </div>}
    <button type="button" className="btn btn-soft rd-action-close" onClick={close}>Close</button>
    {canManage && active && <>
      <button type="button" className="btn btn-soft danger-action rd-action-danger" onClick={() => closeReservation("cancelled")}>
        {detail.group ? "Cancel this room" : "Cancel reservation"}
      </button>
    </>}
    {canManage && confirmed && <button type="button" className="btn btn-accent rd-action-primary" onClick={() => checkIn(reservation)}>
      Assign & check in
    </button>}
    {primaryCollection
      ? <button type="button" className="btn desk-primary rd-action-primary" onClick={() => collectPayment(reservation)}>Collect payment</button>
      : canManage && inHouse && <button type="button" className="btn desk-primary rd-action-primary" onClick={() => checkOut(reservation)}>
      Review checkout
    </button>}
    </div>
  </div>}>
    {!canManage && <div className="rd-stay-strip" aria-label="Reservation at a glance">
      <div><span>Guest</span><strong>{label(reservation.guest_name)}</strong></div>
      <div><span>Room</span><strong>{label(reservation.room_type)}{reservation.room_number ? ` · ${label(reservation.room_number)}` : " · Not assigned"}</strong></div>
      <div><span>Stay</span><strong>{stayRange}</strong></div>
      <div><span>Guests</span><strong>{label(reservation.guests)}</strong></div>
      {(arrivalToday || departureToday) && <div className="rd-stay-alerts">{arrivalToday && <span className="arrival-chip warn">Arrival today</span>}{departureToday && <span className="arrival-chip warn">Departure today</span>}</div>}
    </div>}
    <div className="rd-tabs" role="tablist" aria-label="Reservation details">
      {tabs.map((tab, index) => <button key={tab} type="button" role="tab" id={`${tabId}-tab-${tab}`} aria-controls={`${tabId}-panel-${tab}`} aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1} onClick={() => setActiveTab(tab)} onKeyDown={event => onTabKeyDown(event, index)}>{tab === "overview" ? "Overview" : tab === "payments" ? (canManage ? "Billing & folio" : "Payments") : tab === "requests" ? "Requests" : "History"}</button>)}
    </div>
    <div role="tabpanel" id={`${tabId}-panel-overview`} aria-labelledby={`${tabId}-tab-overview`} hidden={activeTab !== "overview"} className="rd-tab-panel">
    {justCreated && <div role="status" className="desk-success"><CheckCircle2 size={19} aria-hidden="true" /> {detail.group ? `${detail.group.rooms.length} reservations created` : "Reservation created"}</div>}
    {detail.group && openRoom && <RoomsBookedTogether group={detail.group} currentId={String(reservation.id)} today={today} onOpen={openRoom}
      onCollect={canManage && canFinancial ? collectGroup : undefined} onCancel={canManage ? cancelGroup : undefined} />}
    <div className="reservation-detail-grid rd-grid">
      {canManage && <ReservationReadinessPanel key={String(detail.invoice?.balance)} reservationId={reservation.id} mode={inHouse ? "checkOut" : "checkIn"} variant="review" />}
      <section className="rd-card rd-stay-card">
        <h3><BedDouble size={15} aria-hidden="true" /> Stay summary</h3>
        <dl>
          <div>
            <dt>Guest</dt>
            <dd>{label(reservation.guest_name)}</dd>
          </div>
          <div>
            <dt>Room type</dt>
            <dd>{label(reservation.room_type)}</dd>
          </div>
          <div>
            <dt>Dates</dt>
            <dd>
              {label(reservation.check_in)} to {label(reservation.check_out)}
            </dd>
          </div>
          {frozenNightly.length > 0 && (frozenNightly.some(night => night.rate !== frozenNightly[0].rate) ? frozenNightly.map(night => <div key={night.date}>
            <dt>{night.date}</dt>
            <dd>{peso(night.rate)}</dd>
          </div>) : <div>
            <dt>Nightly rate</dt>
            <dd>{peso(frozenNightly[0].rate)}</dd>
          </div>)}
          {promo && <div>
            <dt>Promo {promo.code}</dt>
            <dd>{pesoExact(-promo.discount)} ({promo.offer})</dd>
          </div>}
          <div>
            <dt>Guests</dt>
            <dd>{label(reservation.guests)}</dd>
          </div>
          <div>
            <dt>Room assignment</dt>
            <dd>{detail.room && onViewRoom ? <button type="button" className="table-action action-neutral" onClick={() => onViewRoom(detail.room!)}>Room {label(reservation.room_number || detail.room.number)}</button> : label(reservation.room_number || "Not assigned")}</dd>
          </div>
          <div>
            <dt>Expected arrival</dt>
            <dd>{label(reservation.expected_arrival || "Not provided")}</dd>
          </div>
          <div>
            <dt>Identity</dt>
            <dd>
              <StatusBadge status={String(reservation.identity_status || "unverified")} label={label(reservation.identity_status || "unverified")} />
            </dd>
          </div>
        </dl>
      </section>
      {detail.guest && <section className="rd-card rd-contact-card">
        <h3><Users size={15} aria-hidden="true" /> Guest contact</h3>
        <dl>
          <div>
            <dt>Email</dt>
            <dd>{label(reservation.guest_email || detail.guest.email || "Not provided")}</dd>
          </div>
          <div>
            <dt>Phone for this stay</dt>
            <dd>{label(reservation.guest_phone || detail.guest.phone || "Not provided")}</dd>
          </div>
          <div>
            <dt>Nationality</dt>
            <dd>{label(detail.guest.nationality || "Not provided")}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{label(detail.guest.address || "Not provided")}</dd>
          </div>
          <div>
            <dt>Loyalty</dt>
            <dd>{label(detail.guest.loyalty_tier)}</dd>
          </div>
          <div>
            <dt>Preferences</dt>
            <dd>{label(detail.guest.preferences || "None")}</dd>
          </div>
        </dl>
      </section>}
      {canManage ? <FolioSummary reservation={reservation} invoice={detail.invoice}>
        <button type="button" className="btn btn-soft" onClick={event => {
          setActiveTab("payments");
          const tab = document.getElementById(`${tabId}-tab-payments`);
          tab?.focus();
          event.currentTarget.closest(".modal-body")?.scrollTo?.(0, 0);
        }}>View billing &amp; folio</button>
      </FolioSummary> : <section className="rd-card rd-payment-card">
        <h3><Wallet size={15} aria-hidden="true" /> Payment summary</h3>
        <dl>
          <div>
            <dt>Original stay total</dt>
            <dd>{peso(reservation.total)}</dd>
          </div>
          <div>
            <dt>Current folio total</dt>
            <dd>{peso(detail.invoice?.amount ?? reservation.total)}</dd>
          </div>
          <div>
            <dt>Required deposit</dt>
            <dd>{peso(reservation.deposit_required)}</dd>
          </div>
          <div>
            <dt>Applied payments</dt>
            <dd>{peso(detail.invoice?.paid ?? reservation.deposit)}</dd>
          </div>
          <div>
            <dt>Balance</dt>
            <dd>{deskMoney(balance)}</dd>
          </div>
          <div>
            <dt>Folio credit</dt>
            <dd>{pesoExact(detail.invoice?.credit_balance)}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={String(detail.invoice?.status ?? reservation.payment_status)} label={label(detail.invoice?.status ?? reservation.payment_status)} />
            </dd>
          </div>
        </dl>
      </section>}
      <section className="rd-card rd-requests-card">
        <h3><ClipboardCheck size={15} aria-hidden="true" /> Requests and notes</h3>
        {requestOptions.length > 0 && <div className="detail-request-chips">
          <b>Requested at booking:</b>
          <ul className="chip-row">
            {requestOptions.map(option => <li key={option}>{requestLabel(option)}</li>)}
          </ul>
        </div>}
        <p>
          {label(reservation.special_requests || detail.guest?.special_requests || "No special requests")}
        </p>
        {reservation.cancellation_reason && <p>
          <strong>Closure note:</strong>{" "}
          {label(reservation.cancellation_reason)}
        </p>}
      </section>
      <section className="rd-card rd-room-card">
        <h3><DoorClosed size={15} aria-hidden="true" /> Room assignment</h3>
        <dl>
          <div><dt>Assigned room</dt><dd>{reservation.room_number ? `Room ${label(reservation.room_number)}` : "Not assigned"}</dd></div>
          <div><dt>Reserved type</dt><dd>{label(reservation.room_type)}</dd></div>
          {detail.room && <>
            <div><dt>Room status</dt><dd><StatusBadge status={String(detail.room.status)} label={label(detail.room.status)} /></dd></div>
            <div><dt>Housekeeping</dt><dd>{label(detail.room.housekeeping)}</dd></div>
          </>}
        </dl>
      </section>
    </div>
    <AmenitySnapshot value={reservation.amenity_snapshot} />
    {(canManage || oversight) && <ReservationPartyPanel reservationId={reservation.id} editable={canManage && (confirmed || inHouse)} canSetDnd={canSetDnd} variant="review" />}
    {oversight && <ReservationDnrOverridePanel reservationId={String(reservation.id)} />}
    </div>
    <div role="tabpanel" id={`${tabId}-panel-payments`} aria-labelledby={`${tabId}-tab-payments`} hidden={activeTab !== "payments"} className="rd-tab-panel rd-tab-list">
    {canManage && justDeparted && reservation.status === "checked_out" && <div role="status" className="desk-success">
      <CheckCircle2 size={19} aria-hidden="true" /> Checkout complete
      {canFinancial && checkoutFolio && <HotelPdfDownload kind="checkout-folio" id={String(reservation.id)} label="Download checkout folio" className="btn btn-soft" />}
    </div>}
    <div className={canManage ? "desk-folio" : undefined}>
    {canManage && <FolioSummary reservation={reservation} invoice={detail.invoice} compact>
      <button type="button" className="btn btn-soft" onClick={refresh}>Refresh folio</button>
    </FolioSummary>}
    <div className={canManage ? "desk-activity" : undefined}>
    <RoomNights nights={detail.roomNights ?? []} checkIn={String(reservation.check_in)} checkOut={String(reservation.check_out)} />
    {canManage && <FolioLedger detail={detail}
      onReceipt={canIssueDocument ? paymentId => generateDocument({ documentType: "receipt", paymentId }) : undefined}
      onReverse={canAdjust ? reverseCharge : undefined} />}
    {canManage && inHouse && <details className="desk-fees">
      <summary>Add a hotel fee</summary>
      <HotelFeePicker reservationId={reservation.id} onPosted={refresh} />
    </details>}
    {!canManage && <>
    {!detail.charges.length && !detail.adjustments.length && !detail.payments.length && !detail.refunds.length && !detail.documents.length && <p className="rd-empty">No financial activity recorded for this reservation.</p>}
    {detail.charges.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><ReceiptText size={15} aria-hidden="true" /> Folio charges</h3>
      {detail.charges.map(charge => <div className="rd-row" key={charge.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(charge.description)} <span className="rd-row-sub">· {label(charge.category)}</span>
          </span>
          <strong className="rd-amount">{pesoExact(charge.amount)}</strong>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(charge.status ?? "posted")} label={label(charge.status ?? "posted")} />
          {canAdjust && charge.status !== "reversed" && <button className="btn btn-soft rd-mini" onClick={() => reverseCharge(charge)}>
            Reverse
          </button>}
        </div>
      </div>)}
    </section>}
    {detail.adjustments.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><Scale size={15} aria-hidden="true" /> Adjustments, credits and write-offs</h3>
      {detail.adjustments.map(adjustment => <div className="rd-row" key={adjustment.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(adjustment.transaction_type)} <span className="rd-row-sub">· {label(adjustment.reason)}</span>
          </span>
          <strong className="rd-amount">
            {adjustment.direction === "credit" ? "-" : "+"}
            {pesoExact(adjustment.amount)}
          </strong>
        </div>
      </div>)}
    </section>}
    {detail.payments.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><Wallet size={15} aria-hidden="true" /> Payment history</h3>
      {detail.payments.map(payment => <div className="rd-row" key={payment.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(payment.purpose)} <span className="rd-row-sub">· {label(payment.method)} · {label(payment.reference)}</span>
            {(payment.submitted_at || payment.created_at) && <span className="rd-row-sub rd-row-date"> · {formatPaymentSubmittedAt(String(payment.submitted_at ?? payment.created_at))}</span>}
            {payment.decision_reason ? <span className="rd-row-sub"> — {label(payment.decision_reason)}</span> : ""}
          </span>
          <strong className="rd-amount">
            {payment.purpose === "refund" ? "-" : ""}
            {pesoExact(payment.amount)}
          </strong>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(payment.status)} label={label(payment.status)} />
          {canIssueDocument && payment.status === "paid" && <button className="btn btn-soft rd-mini" onClick={() => generateDocument({ documentType: "receipt", paymentId: String(payment.id) })}>
            View receipt
          </button>}
        </div>
      </div>)}
    </section>}
    {detail.refunds.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><CircleDollarSign size={15} aria-hidden="true" /> Refunds</h3>
      {detail.refunds.map(refund => <div className="rd-row" key={refund.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(refund.reference || "Sent to Finance")}
          </span>
          <strong className="rd-amount">{pesoExact(refund.eligible_amount)}</strong>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(refund.status)} label={label(refund.status)} />
        </div>
      </div>)}
      {detail.refundAttempts.map(attempt => <div className="rd-row" key={attempt.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            Attempt <span className="rd-row-sub">· {label(attempt.reason || attempt.reference || "recorded")}</span>
          </span>
          <span className="rd-row-sub">{label(attempt.attempted_at)}</span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(attempt.status)} label={label(attempt.status)} />
        </div>
      </div>)}
    </section>}
    </>}
    {detail.documents.length > 0 && <section className="reservation-payment-history rd-list rd-docs">
      <h3><FileText size={15} aria-hidden="true" /> Financial documents</h3>
      {detail.documents.map(document => <div className="rd-row rd-doc-row" key={document.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(document.document_number)} <span className="rd-row-sub">· {label(document.document_type)}</span>
          </span>
          <span className="rd-row-sub">{label(document.created_at)}</span>
        </div>
      </div>)}
    </section>}
    </div>
    </div>
    </div>
    <div role="tabpanel" id={`${tabId}-panel-requests`} aria-labelledby={`${tabId}-tab-requests`} hidden={activeTab !== "requests"} className="rd-tab-panel rd-tab-list">
    {!detail.changeRequests.length && !detail.requests.length && !(oversight && canViewTransportation && detail.transportation?.length) && <p className="rd-empty">No guest request activity recorded. Booking notes remain in Overview.</p>}
    {detail.changeRequests.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><CalendarCheck size={15} aria-hidden="true" /> Guest change requests</h3>
      {detail.changeRequests.map(request => <div className="rd-row" key={request.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(request.reason)} <span className="rd-row-sub">· {label(request.requested_check_in || "same check-in")} to{" "}
              {label(request.requested_check_out || "same check-out")} ·{" "}
              {label(request.requested_room_type || "same room type")}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(request.status)} label={label(request.status)} />
        </div>
      </div>)}
    </section>}
    {detail.requests.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><Bell size={15} aria-hidden="true" /> Guest requests</h3>
      {detail.requests.map(request => <div className="rd-row" key={request.id}>
        <div className="rd-row-main"><span className="rd-row-title">{label(request.request)} <span className="rd-row-sub">· {label(request.department)}</span></span></div>
        <div className="rd-row-foot"><StatusBadge status={String(request.status)} label={label(request.status)} /></div>
      </div>)}
    </section>}
    {oversight && canViewTransportation && detail.transportation && detail.transportation.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><CarTaxiFront size={15} aria-hidden="true" /> Transportation</h3>
      {detail.transportation.map(trip => <div className="rd-row" key={trip.id}>
        <div className="rd-row-main"><span className="rd-row-title">{label(trip.service_type)} <span className="rd-row-sub">· {label(trip.pickup_location)} → {label(trip.dropoff_location)} · {label(trip.pickup_date)}{trip.pickup_time ? ` ${label(trip.pickup_time)}` : ""} · {label(trip.driver_name || "No driver assigned")}{Number(trip.fare_amount || 0) > 0 ? ` · ${peso(trip.fare_amount)}` : ""}</span></span></div>
        <div className="rd-row-foot"><StatusBadge status={String(trip.status).toLowerCase()} label={label(trip.status)} /></div>
      </div>)}
    </section>}
    </div>
    <div role="tabpanel" id={`${tabId}-panel-history`} aria-labelledby={`${tabId}-tab-history`} hidden={activeTab !== "history"} className="rd-tab-panel rd-tab-list">
    {oversight && <ReservationLifecycle detail={detail} />}
    <ReservationActivity reservation={reservation} assignments={detail.assignments} payments={detail.payments} closedAt={detail.closedAt} />
    <details className="reservation-payment-history rd-list reservation-room-history">
      <summary><DoorClosed size={15} aria-hidden="true" /> Room history · {detail.assignments.length} recorded allocations</summary>
      {!detail.assignments.length && <p>No room allocations recorded.</p>}
      {detail.assignments.map(assignment => <div className="rd-row" key={assignment.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(assignment.room_id)} <span className="rd-row-sub">· {label(assignment.reason || "Room assignment")} ·{" "}
              {label(assignment.check_in)} to {label(assignment.check_out)}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(assignment.status)} label={label(assignment.status)} />
        </div>
      </div>)}
    </details>
    {oversight && <section className="reservation-payment-history rd-list">
      <h3><BedDouble size={15} aria-hidden="true" /> Room &amp; readiness</h3>
      <div className="rd-row">
        <div className="rd-row-main">
          <span className="rd-row-title">Reserved type <span className="rd-row-sub">· {label(reservation.room_type)}</span></span>
        </div>
      </div>
      <div className="rd-row">
        <div className="rd-row-main">
          <span className="rd-row-title">
            Physical room <span className="rd-row-sub">· {reservation.room_number ? `Room ${label(reservation.room_number)} · ${label(detail.room?.housekeeping ?? "unknown housekeeping")}` : "Not assigned"}</span>
          </span>
        </div>
        {reservation.room_number && detail.room && <div className="rd-row-foot">
          <StatusBadge status={String(detail.room.status)} label={label(detail.room.status)} />
        </div>}
      </div>
      {detail.maintenance.map(order => <div className="rd-row" key={order.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">Maintenance block <span className="rd-row-sub">· {label(order.issue)}</span></span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(order.status)} label={label(order.status)} />
        </div>
      </div>)}
    </section>}
    {oversight && detail.approvals && detail.approvals.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><ClipboardCheck size={15} aria-hidden="true" /> Manager approvals</h3>
      {detail.approvals.map(request => <div className="rd-row" key={request.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(request.request_type)} <span className="rd-row-sub">· {label(request.reason || "—")} · {fmtStamp(request.requested_at)}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(request.status)} label={label(request.status)} />
          {request.status === "pending" && onReviewException && <button className="btn btn-soft rd-mini" onClick={() => onReviewException(reservation)}>
            <Eye size={13} /> Review Exception
          </button>}
        </div>
      </div>)}
    </section>}
    {detail.room && <section className="reservation-payment-history rd-list">
      <h3><DoorClosed size={15} aria-hidden="true" /> Assigned room readiness</h3>
      <div className="rd-row">
        <div className="rd-row-main">
          <span className="rd-row-title">
            Room {label(detail.room.number)} <span className="rd-row-sub">· {label(detail.room.housekeeping)}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(detail.room.status)} label={label(detail.room.status)} />
        </div>
      </div>
      {detail.maintenance.map(order => <div className="rd-row" key={order.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">Maintenance block <span className="rd-row-sub">· {label(order.issue)}</span></span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(order.status)} label={label(order.status)} />
        </div>
      </div>)}
    </section>}
    </div>
  </Modal>;
}
