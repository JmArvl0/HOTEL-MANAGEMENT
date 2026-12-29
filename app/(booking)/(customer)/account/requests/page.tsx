import { SlidingRail } from "@/components/ui/sliding-rail";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingHoldsSection } from "@/components/customer/booking-holds-section";
import { GuestRequestForm } from "@/components/customer/guest-request-form";
import { GuestRequestCard, type GuestRequestItem } from "@/components/customer/guest-request-history";
import { ReservationHistoryFooter } from "@/components/customer/reservation-history-footer";
import { ServiceScope, stayLabel } from "@/components/customer/service-stay";
import { getGuestReservation, getGuestReservations } from "@/lib/booking";
import { getCustomerRequests } from "@/lib/customer";
import { requireCustomerSession } from "@/lib/customer-auth";
import { isCalendarDate } from "@/lib/input-validation";
import { groupRequestBatches, type RequestBatch } from "@/lib/request-batches";
import { portalCatalogOptions } from "@/lib/request-catalog";
import { paginateTableRows } from "@/lib/table-pagination";
import "@/components/customer/guest-service.css";

const eligibleStatuses = ["confirmed", "checked_in"];
const isActive = (batch: RequestBatch) => batch.items.some(item =>
  ["pending", "approved"].includes(item.approval_status) && ["open", "in_progress"].includes(item.status));

// Keep staff priority, escalation and future room assignments
// out of client component props. Only a declined item carries a guest-facing note.
function guestItem(row: Awaited<ReturnType<typeof getCustomerRequests>>[number]): GuestRequestItem {
  const { id, request, request_type, batch_id, approval_status, approved_at, department,
    status, created_at, reservation_id, reservation, version, repair } = row;
  return {
    id, request, request_type, batch_id, approval_status, approved_at, department, status,
    created_at, reservation_id, version,
    repair: department === "maintenance" && repair && typeof repair === "object" && !Array.isArray(repair) ? {
      equipment: typeof repair.equipment === "string" ? repair.equipment : undefined,
      hasPhoto: repair.hasPhoto === true,
    } : undefined,
    requestedCheckOut: request_type === "stay_extension" && typeof row.requested_check_out === "string"
      && isCalendarDate(row.requested_check_out) ? row.requested_check_out : undefined,
    stayName: reservation?.status === "checked_in" && reservation.room_number
      ? "Room " + reservation.room_number : reservation?.room_type,
    approval_note: approval_status === "rejected" ? row.approval_note : null,
    stay: reservation ? stayLabel(reservation) : undefined,
  };
}

export default async function RequestsPage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[]; reservation?: string; arrange?: string; status?: string }>;
}) {
  const session = await requireCustomerSession();
  const { page, reservation, arrange, status } = await searchParams;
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
  const batches = groupRequestBatches(scoped.map(guestItem));
  const featured = batches.find(isActive);
  const history = batches.filter(batch => batch !== featured);
  const filter = status === "active" || status === "past" ? status : "all";
  const results = history.filter(batch => filter === "all" || isActive(batch) === (filter === "active"));
  const { rows, ...pagination } = paginateTableRows(results, Number((Array.isArray(page) ? page[0] : page) ?? 1), 10);
  const openInitially = Boolean(requestedStay && arrange === "1");

  return (
    <div className="customer-requests-page">
      <GuestRequestForm key={`${requestedStay?.id ?? "all"}:${openInitially}`}
        reservations={eligible} options={options} openInitially={openInitially}
        scope={requestedStay && <ServiceScope stay={requestedStay} href="/account/requests" />}
        featured={featured && <GuestRequestCard key={featured.key} batch={featured} featured scoped={!!requestedStay} />}
      />
      {!requestedStay && <BookingHoldsSection userId={userId} />}
      {!!history.length && <section className="gr-log gr-panel">
        <div className="gr-spread">
          <h2>Request history</h2>
          <nav className="gr-tabs" aria-label="Filter request history"><SlidingRail active={filter}>
            {(["all", "active", "past"] as const).map(name => {
              const params = new URLSearchParams();
              if (reservation) params.set("reservation", reservation);
              if (name !== "all") params.set("status", name);
              return <Link key={name} scroll={false} aria-current={filter === name ? "page" : undefined}
                href={"/account/requests" + (params.size ? "?" + params.toString() : "")}>
                {{ all: "All", active: "Active", past: "Past" }[name]}
              </Link>;
            })}
          </SlidingRail></nav>
        </div>
        {rows.map(batch => <GuestRequestCard key={batch.key} batch={batch} scoped={!!requestedStay} />)}
        {!rows.length && <p role="status">No {filter} requests in this list.</p>}
        {pagination.pageCount > 1 && <ReservationHistoryFooter {...pagination} status={filter} reservationId={requestedStay?.id} noun="requests" />}
      </section>}
    </div>
  );
}
