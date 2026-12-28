import { RequestRepair } from "@/components/maintenance/request-repair";
import { BookOpenText, ChevronDown } from "lucide-react";
import { notFound } from "next/navigation";
import { BookingHoldsSection } from "@/components/customer/booking-holds-section";
import { GuestRequestForm } from "@/components/customer/guest-request-form";
import { ReservationHistoryFooter } from "@/components/customer/reservation-history-footer";
import { ServiceScope, stayLabel } from "@/components/customer/service-stay";
import { WithdrawRequestButton } from "@/components/customer/withdraw-request-button";
import { StatusBadge } from "@/components/ui";
import { getGuestReservation, getGuestReservations } from "@/lib/booking";
import { getCustomerRequests } from "@/lib/customer";
import { requireCustomerSession } from "@/lib/customer-auth";
import { formatHotelDateTime } from "@/lib/format";
import { groupRequestBatches, requestCode } from "@/lib/request-batches";
import { portalCatalogOptions } from "@/lib/request-catalog";
import { requestLabel } from "@/lib/request-options";
import { paginateTableRows } from "@/lib/table-pagination";
import "@/components/customer/guest-service.css";

const APPROVAL_LABELS = { pending: "Pending review", approved: "Approved", rejected: "Declined", withdrawn: "Withdrawn" };
const eligibleStatuses = ["confirmed", "checked_in"];

type RequestItem = Awaited<ReturnType<typeof getCustomerRequests>>[number];

function itemLabel(item: RequestItem) {
  return item.request_type ? requestLabel(item.request_type) : item.request;
}

function ServiceItem({ item }: { item: RequestItem }) {
  const label = itemLabel(item);
  const note = item.request_type && item.request !== label
    ? item.request.startsWith(`${label}: `) ? item.request.slice(label.length + 2) : item.request
    : null;
  const statusClass = item.status === "in_progress" ? "in-progress"
    : item.status === "completed" ? "completed"
    : item.status === "cancelled" || item.approval_status === "rejected" ? "cancelled" : "open";
  return (
    <li className={`cgr-status-${statusClass}`}>
      <div>
        {item.department === "maintenance" && <RequestRepair id={item.id} issue={item.request} repair={item.repair} />}
        <b>{label}</b>
        <small>{item.department.replaceAll("_", " ")}</small>
        {note && <small className="cgr-item-note">“{note}”</small>}
        {item.approval_status === "rejected" && item.approval_note && <small className="cgr-approval-note">Front Desk · {item.approval_note}</small>}
        {item.approved_at && item.approval_status === "approved" && <small className="cgr-item-updated">Updated {formatHotelDateTime(item.approved_at)}</small>}
      </div>
      <StatusBadge status={item.status} size="sm" />
      {item.status === "open" && item.approval_status === "pending" && <WithdrawRequestButton id={item.id} version={item.version} />}
    </li>
  );
}

export default async function RequestsPage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[]; reservation?: string; arrange?: string }>;
}) {
  const session = await requireCustomerSession();
  const { page, reservation, arrange } = await searchParams;
  const userId = session.user.id;
  const requestedStay = reservation ? await getGuestReservation(userId, reservation) : null;
  if (reservation && !requestedStay) notFound();

  const [requests, reservations, options] = await Promise.all([
    getCustomerRequests(userId),
    requestedStay ? [requestedStay] : getGuestReservations(userId, eligibleStatuses),
    portalCatalogOptions(),
  ]);
  const eligible = reservations
    .filter(stay => eligibleStatuses.includes(stay.status))
    .map(({ id, confirmation_number, room_type, room_number, status, check_in, check_out }) => ({
      id, confirmation_number, room_type, room_number: status === "checked_in" ? room_number : null, status, check_in, check_out,
    }));
  const scoped = requestedStay ? requests.filter(item => item.reservation_id === requestedStay.id) : requests;
  const batches = groupRequestBatches(scoped);
  const { rows, ...pagination } = paginateTableRows(batches, Number((Array.isArray(page) ? page[0] : page) ?? 1), 10);
  const openInitially = Boolean(requestedStay && arrange === "1");

  return (
    <div className="customer-requests-page">
      <section className="customer-page-title">
        <h1>My requests</h1>
        {requestedStay ? <ServiceScope stay={requestedStay} href="/account/requests" />
          : <p>Request a service and follow updates from the hotel team.</p>}
      </section>
      {!requestedStay && <BookingHoldsSection userId={userId} />}
      <GuestRequestForm key={`${requestedStay?.id ?? "all"}:${openInitially}`}
        reservations={eligible} options={options} openInitially={openInitially} />
      {!batches.length ? (
        <div className="customer-empty">
          <BookOpenText aria-hidden="true" /><h2>No requests yet</h2>
          <p>Requests and updates from the hotel team will appear here.</p>
        </div>
      ) : <>
        <h2 className="guest-history-title" id="request-history">Request history</h2>
        <div className="cgr-batches">
          {rows.map(batch => {
            const first = batch.items[0];
            const remaining = batch.items.length - 1;
            const completed = batch.items.filter(item => item.status === "completed").length;
            return (
              <details key={batch.key} className="cgr-batch">
                <summary className="cgr-batch-header">
                  <span className="cgr-batch-heading">
                    <h2>{itemLabel(first)}{remaining > 0 && ` + ${remaining} more`}</h2>
                    {!requestedStay && <small>{first.reservation ? stayLabel(first.reservation) : first.reservation_id}</small>}
                    <small className="cgr-batch-submitted">{requestCode(batch)} · {formatHotelDateTime(first.created_at)}</small>
                  </span>
                  <span className="cgr-batch-meta">
                    {batch.approval === "approved" && <span className="cgr-batch-count">{completed} of {batch.items.length} completed</span>}
                    <span className={`customer-status ${batch.approval}`}>{APPROVAL_LABELS[batch.approval]}</span>
                    <ChevronDown className="cgr-batch-chevron" size={16} aria-hidden="true" />
                  </span>
                </summary>
                <ul className="cgr-batch-items">
                  {batch.items.map(item => <ServiceItem item={item} key={item.id} />)}
                </ul>
              </details>
            );
          })}
        </div>
        <ReservationHistoryFooter {...pagination} reservationId={requestedStay?.id} noun="request batches" />
      </>}
    </div>
  );
}
