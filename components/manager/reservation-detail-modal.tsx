"use client";
import { HavenErrorAlert } from "@/components/ui/haven-error-alert";
import { AmenitySnapshot } from "@/components/booking/amenity-snapshot";
import { useId, useState, useRef, type ComponentProps, type ReactNode } from "react";
import { ArrowUpRight, History, NotebookTabs, BedDouble, Bell, CalendarCheck, CarTaxiFront, ChevronDown, Ellipsis, Plus, RefreshCw, ClipboardCheck, DoorClosed, Eye, FileText, Users, Wallet, CheckCircle2 } from "lucide-react";
import { deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { RoomsBookedTogether, payableRooms } from "@/components/front-desk/rooms-booked-together";
import { BookingRefunds } from "@/components/refunds/reservation-refund";
import { FolioLedger } from "@/components/front-desk/folio-ledger";
import { requestLabel } from "@/lib/request-options";
import { parseFrozenRates } from "@/lib/rate-plans";
import { bookedPromo } from "@/lib/promo-codes";
import { TicketBrand, StayDates } from "./reservation-ticket";
import "./reservation-desk.css";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { Modal } from "@/components/ui/Modal";
import type { StayTimeKind } from "@/lib/stay-time";
import type { RecordItem } from "@/lib/types";
import ReservationPartyPanel from "@/components/manager/reservation-party-panel";
import ReservationReadinessPanel from "@/components/manager/reservation-readiness-panel";
import ReservationActivity from "./reservation-activity";
import { RoomAssignmentHistory } from "./room-assignment-history";
import { HotelPdfDownload } from "@/components/ui/hotel-pdf-download";
import { ReservationDnrOverridePanel } from "@/components/manager/guest-flags-panel";
import HotelFeePicker from "@/components/manager/hotel-fee-picker";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { type ReservationDetail, label, fmtDate, fmtStamp, peso, pesoExact } from "./manager-dashboard-shared";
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
}

function ReservationFrame({ inline, headerBrand, title, titleSuffix, children, footer, className, ...props }:
  ComponentProps<typeof Modal> & { inline?: boolean }) {
  if (!inline) return <Modal {...props} className={className} headerBrand={headerBrand} title={title}
    titleSuffix={titleSuffix} footer={footer}>{children}</Modal>;
  return <div className={className}>
    <div className="stay-banner">{headerBrand}<h2>{title}{titleSuffix}</h2></div>
    <div className="stay-content">{children}</div>
    <div className="stay-footer">{footer}</div>
  </div>;
}

export function ReservationDetailModal({ inline, guestQueue, billingOnly, onViewStay, initialPayments, justCreated, justDeparted, detail, refresh, close, checkIn, closeReservation, collectPayment, openRoom, collectGroup, cancelGroup, postCharge, assignRoom, changeRoom, extendStay, stayTime, updateGuest, requestApproval, routeRequest, checkOut, recoverTurnover, canRecoverTurnover, reverseCharge, recordAdjustment, generateDocument, canFinancial, canManage, canSetDnd, canAdjust, canIssueDocument, oversight, canViewTransportation, onReviewException, viewGuestProfile, onViewRoom }: { inline?: boolean; guestQueue?: ReactNode; billingOnly?: boolean; onViewStay?: () => void; initialPayments: boolean; justCreated?: boolean; justDeparted: boolean; detail: ReservationDetail; refresh: () => void; close: () => void; checkIn: (item: RecordItem) => void; closeReservation: (status: "cancelled" | "no_show") => void; collectPayment: (item: RecordItem) => void; openRoom?: (id: string) => void; collectGroup?: () => void; cancelGroup?: () => void; postCharge: (item: RecordItem) => void; assignRoom: (item: RecordItem) => Promise<string | undefined>; changeRoom: (item: RecordItem) => Promise<string | null | undefined>; extendStay: (item: RecordItem) => void; stayTime: (item: RecordItem, kind: StayTimeKind) => void; updateGuest: (item: RecordItem) => void; requestApproval?: (item: RecordItem) => void; routeRequest: (item: RecordItem) => void; checkOut: (item: RecordItem) => void; recoverTurnover: (item: RecordItem) => void; canRecoverTurnover: boolean; reverseCharge: (item: RecordItem) => void; recordAdjustment: (reservationId: string) => void; generateDocument: (payload: { documentType: "receipt"; paymentId: string; } | { documentType: "folio"; reservationId: string; }) => void; canFinancial: boolean; canManage: boolean; canSetDnd: boolean; canAdjust: boolean; canIssueDocument: boolean; oversight?: boolean; canViewTransportation?: boolean; onReviewException?: (item: RecordItem) => void; viewGuestProfile?: (id: string) => void; onViewRoom?: (room: RecordItem) => void; }) {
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
  const [activeTab, setActiveTab] = useState<"overview" | "payments" | "requests" | "history">(initialPayments ? "payments" : "overview");
  const [billingTool, setBillingTool] = useState<"actions" | "fees" | null>(null);
  const [postingFee, setPostingFee] = useState(false);
  const folioTools = useRef<HTMLButtonElement>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerState, setRegisterState] = useState<"idle" | "editing" | "saving">("idle");
  const registerToggle = useRef<HTMLButtonElement>(null);
  const toolsToggle = useRef<HTMLButtonElement>(null);
  const tabId = useId();
  const credit = folioAmount(detail.invoice?.credit_balance);
  const pending = detail.payments.some(p => p.status === "pending_verification" && p.purpose !== "refund");
  const canCollect = canFinancial && (inHouse || detail.canCollectDepartureBalance) && balance > 0;
  const primaryCollection = canManage && activeTab === "payments" && canCollect;
  const closeTools = () => { setToolsOpen(false); toolsToggle.current?.focus(); };
  const tabs = ["overview", "payments", "requests", "history"] as const;
  const hasTools = Boolean((oversight && active) || (canManage && (active || requestApproval)) || (viewGuestProfile && reservation.guest_id) || (canManage && (confirmed || inHouse)) || (canCollect && !primaryCollection) || (canRecoverTurnover && reservation.status === "checked_out" && (!detail.turnover || detail.turnover.status === "cancelled")) || (canAdjust && detail.invoice) || (canIssueDocument && detail.invoice) || (canFinancial && checkoutFolio));
  const reference = label(reservation.confirmation_number || reservation.id);
  const stayStatus = ({ checked_in: "In-house", checked_out: "Checked out", no_show: "No-show" } as Record<string, string>)[String(reservation.status)] || label(reservation.status);
  const roomNumber = reservation.room_number ?? detail.room?.number;
  const tabIcons = { overview: NotebookTabs, payments: Wallet, requests: Bell, history: History };
  const requests = detail.requests.length + detail.changeRequests.length + (oversight && canViewTransportation ? detail.transportation?.length ?? 0 : 0);
  function showFolio() {
    setActiveTab("payments");
    const tab = document.getElementById(`${tabId}-tab-payments`);
    tab?.focus({ preventScroll: true });
    tab?.closest(".modal-body, .stay-content")?.scrollTo?.(0, 0);
  }
  const folioTitle = Number.isNaN(balance) ? "Balance unavailable" : (credit ?? 0) > 0 && balance === 0 ? "Guest credit" :
    balance > 0 ? "Balance due" : credit === null ? "No amount due" : "Settled";
  const issueDocument = canIssueDocument && detail.invoice && <button type="button" className="btn btn-soft"
    onClick={() => generateDocument({ documentType: "folio", reservationId: String(reservation.id) })}>
    <FileText size={16} />{checkoutFolio ? "Issue updated folio" : reservation.status === "checked_out" && balance === 0 ? "Issue checkout folio" : "Folio statement"}
  </button>;
  const downloadFolio = canFinancial && checkoutFolio && <HotelPdfDownload kind="checkout-folio" id={String(reservation.id)} label="Download checkout folio" />;
  const overpay = canAdjust && !canFinancial && (confirmed || inHouse) && detail.invoice;
  const adjust = canAdjust && detail.invoice && <button type="button" className="btn btn-soft" onClick={() => recordAdjustment(String(reservation.id))}>Adjust folio</button>;
  const refreshButton = <button type="button" className="btn btn-soft" onClick={() => { setBillingTool(null); refresh(); }}>
    <RefreshCw size={16} /> Refresh folio
  </button>;
  const collectButton = <button type="button" className="btn btn-accent" onClick={() => collectPayment(reservation)}>
    <Wallet size={16} />{overpay ? "Accept overpayment" : "Collect payment"}
  </button>;
  const checkoutButton = canManage && inHouse && <button type="button" className="btn btn-accent" onClick={() => checkOut(reservation)}>
    <DoorClosed size={16} /> Review checkout
  </button>;
  const folio = <div className="desk-folio">
    {canManage && justDeparted && reservation.status === "checked_out" && <div role="status" className="desk-success">
      <CheckCircle2 size={19} aria-hidden="true" /> Checkout complete {downloadFolio}
    </div>}
    <div className="folio-figures" aria-label="Folio summary">
      <div className="folio-net" data-clear={balance === 0}>
        <span>{folioTitle}</span>
        <strong>{deskMoney(balance === 0 && credit ? credit : balance)}</strong>
      </div>
      <div className="folio-actions">
        {billingOnly && (Number.isNaN(balance) ? refreshButton : canCollect || overpay ? collectButton : checkoutButton)}
        {!billingOnly && (overpay ? collectButton : refreshButton)}
        <button type="button" aria-label="More folio actions" aria-haspopup="dialog" ref={folioTools}
          className="btn btn-soft" onClick={() => setBillingTool("actions")}><Ellipsis size={18} /></button>
      </div>
      <dl>
        <div><dt>Total charges</dt><dd>{deskMoney(detail.invoice?.amount)}</dd></div>
        <div><dt>Net paid</dt><dd>{deskMoney(detail.invoice?.paid)}</dd></div>
        {!!credit && balance !== 0 && <div><dt>Guest credit</dt><dd>{deskMoney(credit)}</dd></div>}
      </dl>
      {pending && <p role="status">Payment pending. Check Payments before collecting again.</p>}
    </div>
    <BookingRefunds refunds={detail.refunds} />
    <FolioLedger key={reservation.id} detail={detail}
      documentActions={(issueDocument || downloadFolio) && <div className="desk-doc-actions">{issueDocument}{downloadFolio}</div>}
      onReceipt={canIssueDocument ? paymentId => generateDocument({ documentType: "receipt", paymentId }) : undefined}
      onReverse={canAdjust ? reverseCharge : undefined} />
    {billingTool === "actions" && <Modal isOpen title="Folio actions" className="stay-tool-dialog"
      description={String(reservation.guest_name || "Guest") + " · " + reference} onClose={() => setBillingTool(null)}>
      <div className="stay-tool-menu" onClickCapture={e => {
        if ((e.target as HTMLElement).closest("button")) setBillingTool(null);
      }}>
        <section aria-label="Folio">
          {refreshButton}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => setBillingTool("fees")}>Add a hotel fee</button>}
          {canManage && canFinancial && collectGroup && detail.group && payableRooms(detail.group).length > 1 &&
            <button type="button" className="btn btn-soft" onClick={collectGroup}>Collect for all rooms</button>}
          {adjust}
          {issueDocument}
          {canManage && inHouse && (!billingOnly || canCollect) && <button type="button" className="btn btn-soft" onClick={() => checkOut(reservation)}>Review checkout</button>}
          {canRecoverTurnover && reservation.status === "checked_out" && (!detail.turnover || detail.turnover.status === "cancelled") &&
            <button type="button" className="btn btn-soft" onClick={() => recoverTurnover(reservation)}>Create room turnover</button>}
        </section>
      </div>
    </Modal>}
    {billingTool === "fees" && canManage && inHouse && <Modal isOpen title="Add a hotel fee" className="staff-task-dialog fee-counter-dialog"
      size="lg" returnFocusRef={folioTools} closeOnEscape={!postingFee} closeOnOverlayClick={false} showCloseButton={!postingFee}
      onClose={() => { if (!postingFee) setBillingTool(null); }}>
      <HotelFeePicker key={reservation.id} reservationId={reservation.id} onPosted={refresh}
        guestName={String(reservation.guest_name || "Guest")} roomNumber={roomNumber == null ? undefined : String(roomNumber)}
        reference={reference} balance={Number.isFinite(balance) ? balance : null} credit={credit}
        onBusyChange={setPostingFee} onOpenFolio={() => setBillingTool(null)} />
    </Modal>}
  </div>;
  if (billingOnly) return <section className="stay-desk stay-inline billing-ticket" aria-label="Guest bill">
    <div className="stay-banner">
      <TicketBrand reference={reference} stay={reservation} />
      <h2>{String(reservation.guest_name || "Guest")}<span className="rd-header-status">
        <StatusBadge status={String(reservation.status)} label={stayStatus} />
      </span></h2>
      <span className="folio-dates"><CalendarCheck size={15} /> {fmtDate(reservation.check_in)} – {fmtDate(reservation.check_out)}</span>
    </div>
    {folio}
    <footer className="desk-folio-footer">
      <button type="button" className="btn btn-soft" onClick={onViewStay ?? close}><NotebookTabs size={16} /> Stay details <ArrowUpRight size={15} /></button>
      {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => postCharge(reservation)}><Plus size={16} /> Post charge</button>}
    </footer>
  </section>;
  const primaryAction = canManage && confirmed
    ? <button type="button" className="btn btn-accent rd-action-primary" onClick={() => checkIn(reservation)}>Assign &amp; check in</button>
    : primaryCollection ? <button type="button" className="btn desk-primary rd-action-primary" onClick={() => collectPayment(reservation)}>Collect payment</button>
    : canManage && inHouse ? <button type="button" className="btn desk-primary rd-action-primary" onClick={() => checkOut(reservation)}>Review checkout</button> : null;
  return <ReservationFrame isOpen inline={inline} onClose={toolsOpen ? closeTools : close}
    title={String(reservation.guest_name || "Guest")}
    titleSuffix={<span className="rd-header-status"><StatusBadge status={String(reservation.status)} label={stayStatus} /></span>}
    headerBrand={<TicketBrand reference={reference} stay={reservation} />}
    size="xl" className={`reservation-detail-modal stay-desk${canManage ? " desk-reservation" : ""}${inline ? " stay-inline" : ""}`} footer={<div className="room-action-footer">
    {roomConflict && <HavenErrorAlert title={roomConflict} />}
    <div className="reservation-detail-actions">
    {hasTools && <div className="rd-footer-tools">
      <button ref={toolsToggle} type="button" className="btn btn-soft rd-tools-toggle" aria-expanded={toolsOpen}
        aria-haspopup="dialog" aria-controls={toolsOpen ? `${tabId}-tools` : undefined} onClick={() => setToolsOpen(open => !open)}>Reservation tools <ChevronDown size={15} aria-hidden="true" /></button>
      {toolsOpen && <Modal isOpen onClose={closeTools} title="Reservation tools" returnFocusRef={toolsToggle} description={String(reservation.guest_name || "Guest") + " · " + reference} className="stay-tool-dialog">
      <div id={`${tabId}-tools`} className="stay-tool-menu" onClick={event => {
        if ((event.target as HTMLElement).closest("button")) closeTools();
      }}>
        <section aria-label="Guest"><strong>Guest</strong>
          {viewGuestProfile && reservation.guest_id && <button type="button" className="btn btn-soft" onClick={() => viewGuestProfile(String(reservation.guest_id))}>Guest profile</button>}
          {canManage && ["confirmed", "checked_in"].includes(String(reservation.status)) && <button type="button" className="btn btn-soft" onClick={() => updateGuest(reservation)}>Update guest details</button>}
          {canManage && ["confirmed", "checked_in"].includes(String(reservation.status)) && <button type="button" className="btn btn-soft" onClick={() => routeRequest(reservation)}>Route request</button>}
        </section>
        <section aria-label="Stay"><strong>Stay</strong>
          {canManage && requestApproval && <button type="button" className="btn btn-soft" onClick={() => requestApproval(reservation)}>Request an exception</button>}
          {oversight && !canManage && active && <button type="button" className="btn btn-soft" onClick={() => detail.group && cancelGroup ? cancelGroup() : closeReservation("cancelled")}>Cancellation preview</button>}
          {canManage && active && <button type="button" className="btn btn-soft danger-action" onClick={() => detail.group && reservation.status === "pending" && cancelGroup ? cancelGroup() : closeReservation("cancelled")}>{detail.group ? reservation.status === "pending" ? "Cancel rooms" : "Cancel this room" : "Cancel reservation"}</button>}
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
          {overpay && <button type="button" className="btn btn-soft" onClick={() => collectPayment(reservation)}>Accept overpayment</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => postCharge(reservation)}>Post charge</button>}
          {adjust}{issueDocument}{downloadFolio}
        </section>
      </div></Modal>}
    </div>}
    {!inline && <button type="button" className="btn btn-soft rd-action-close" onClick={close}>Close</button>}
    {activeTab !== "overview" && primaryAction}
    {activeTab === "overview" && <button type="button" className="btn btn-soft stay-folio-link" onClick={showFolio}>
      <Wallet size={16} aria-hidden="true" /> Folio · {Number.isNaN(balance) ? "View" : balance === 0 ? credit ? deskMoney(credit) + " credit" : "Zero balance" : deskMoney(balance) + " due"}
    </button>}
    </div>
  </div>}>
    <StayDates stay={reservation} today={today} />
    <SlidingRail active={activeTab} role="tablist" aria-label="Reservation details">
      {tabs.map(tab => {
        const Icon = tabIcons[tab];
        return <button key={tab} type="button" role="tab" id={`${tabId}-tab-${tab}`} aria-controls={`${tabId}-panel-${tab}`}
          aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1} onClick={() => setActiveTab(tab)}>
          <Icon size={16} aria-hidden="true" />
          {tab === "overview" ? "Overview" : tab === "payments" ? "Folio" : tab === "requests" ? "Requests" : "History"}
          {tab === "requests" && requests > 0 && <b>{requests}</b>}
        </button>;
      })}
    </SlidingRail>
    <div role="tabpanel" id={`${tabId}-panel-overview`} aria-labelledby={`${tabId}-tab-overview`} hidden={activeTab !== "overview"} className="rd-tab-panel">
    {justCreated && <div role="status" className="desk-success"><CheckCircle2 size={19} aria-hidden="true" /> {detail.group ? `${detail.group.rooms.length} reservations created` : "Reservation created"}</div>}
    {detail.group && openRoom && <RoomsBookedTogether group={detail.group} currentId={String(reservation.id)} today={today} onOpen={openRoom}
      onCollect={canManage && canFinancial ? collectGroup : undefined} onCancel={canManage ? cancelGroup : undefined} />}
    <div className="stay-overview-split">
      {(canManage || oversight) && (inHouse || confirmed) && <ReservationReadinessPanel key={String(detail.invoice?.balance)} reservationId={reservation.id}
        mode={inHouse ? "checkOut" : "checkIn"} variant="desk" action={guestQueue ?? primaryAction} />}
    <div className="stay-links">
      <button type="button" disabled={!viewGuestProfile || !reservation.guest_id} onClick={() => viewGuestProfile?.(String(reservation.guest_id))}>
        <Users size={19} /><span>Guest &amp; ID<small>{reservation.identity_status === "verified" ? "ID verified" : label(reservation.identity_status || "Unverified")}</small></span>
        {viewGuestProfile && reservation.guest_id && <ArrowUpRight size={16} />}
      </button>
      <button type="button" disabled={!onViewRoom || !detail.room} onClick={() => detail.room && onViewRoom?.(detail.room)}>
        <BedDouble size={19} /><span>{roomNumber ? "Room " + roomNumber : "Unassigned"}
          <small>{detail.room ? Array.from(new Set([detail.room.status, detail.room.housekeeping].filter(Boolean).map(value => label(value)))).join(" · ") : label(reservation.room_type)}</small></span>
        {onViewRoom && detail.room && <ArrowUpRight size={16} />}
      </button>
    </div>
    </div>
    <div className="stay-disclosures">
      <details>
        <summary>Stay details <span>{label(reservation.source)}</span></summary>
        <dl>
          <div><dt>Dates</dt><dd>{label(reservation.check_in)} to {label(reservation.check_out)}</dd></div>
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
          <div><dt>Room type</dt><dd>{label(reservation.room_type)}</dd></div>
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
      </details>
      {detail.guest && <details>
        <summary>Guest contact &amp; preferences <span>{label(detail.guest.loyalty_tier)}</span></summary>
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
      </details>}
      <details>
        <summary>Payment breakdown <span>{label(detail.invoice?.status ?? reservation.payment_status)}</span></summary>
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
      </details>
      {(requestOptions.length > 0 || reservation.special_requests || detail.guest?.special_requests || reservation.cancellation_reason) && <section className="stay-notes">
        <h3><ClipboardCheck size={15} aria-hidden="true" /> Requests and notes</h3>
        {requestOptions.length > 0 && <div className="detail-request-chips">
          <b>Requested at booking:</b>
          <ul className="chip-row">
            {requestOptions.map(option => <li key={option}>{requestLabel(option)}</li>)}
          </ul>
        </div>}
        {(reservation.special_requests || detail.guest?.special_requests) && <p>{label(reservation.special_requests || detail.guest?.special_requests)}</p>}
        {reservation.cancellation_reason && <p>
          <strong>Closure note:</strong>{" "}
          {label(reservation.cancellation_reason)}
        </p>}
      </section>}
    </div>
    <AmenitySnapshot value={reservation.amenity_snapshot} />
    {(canManage || oversight) && <>
      <button type="button" className="btn btn-soft stay-register" aria-haspopup="dialog" ref={registerToggle}
        onClick={() => { setRegisterState("idle"); setRegisterOpen(true); }}>
        <Users size={17} /> Staying guests <ArrowUpRight size={15} />
      </button>
      {registerOpen && <Modal isOpen title="Staying guests" className="reservation-detail-modal stay-register-dialog"
        description={String(reservation.guest_name || "Guest") + " · " + reference} size="lg"
        returnFocusRef={registerToggle} unsaved={registerState === "editing"} closeOnOverlayClick={false}
        onClose={() => { if (registerState !== "saving") setRegisterOpen(false); }}>
        <ReservationPartyPanel reservationId={reservation.id} editable={canManage && (confirmed || inHouse)}
          onEditState={setRegisterState} onChanged={refresh} canSetDnd={canSetDnd} />
      </Modal>}
    </>}
    {oversight && <ReservationDnrOverridePanel reservationId={String(reservation.id)} reference={reference} status={String(reservation.status)} />}
    </div>
    <div role="tabpanel" id={`${tabId}-panel-payments`} aria-labelledby={`${tabId}-tab-payments`} hidden={activeTab !== "payments"} className="rd-tab-panel rd-tab-list">
    {folio}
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
        <div className="rd-row-main">
          <span className="rd-row-title">{label(request.request)} <span className="rd-row-sub">· {label(request.department)}</span></span>
          {request.request_type === "stay_extension" && request.requested_check_out &&
            <span className="rd-row-sub">Requested checkout · {fmtDate(request.requested_check_out)}</span>}
        </div>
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
    <RoomAssignmentHistory assignments={detail.assignments} />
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
            <Eye size={13} /> Review request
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
  </ReservationFrame>;
}
