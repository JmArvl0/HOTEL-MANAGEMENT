import { GuestReservationCard } from "@/components/customer/guest-reservation-card";
import Link from "next/link";
import { CalendarDays, Search } from "lucide-react";
import { HavenEmptyState } from "@/components/ui";
import { ReservationHistoryFooter } from "@/components/customer/reservation-history-footer";
import { ReservationHistoryToolbar } from "@/components/customer/reservation-history-toolbar";
import { getGuestReservations, getRoomCatalog } from "@/lib/booking";
import {
  filterReservationHistory,
  getGuestHistoryInvoices,
  getGuestSubmittedDeposits,
  groupReservations,
  type ReservationCategory,
  type ReservationHistoryStatus,
} from "@/lib/customer";
import { requireCustomerSession } from "@/lib/customer-auth";
import { BookingHoldsSection } from "@/components/customer/booking-holds-section";
import { paginateTableRows } from "@/lib/table-pagination";

const statusFilters: { value: ReservationHistoryStatus; label: string; heading: string; category?: ReservationCategory }[] = [
  { value: "all", label: "All reservations", heading: "All reservations" },
  { value: "current", label: "Current stay", heading: "Current stay", category: "current" },
  { value: "upcoming", label: "Upcoming", heading: "Upcoming reservations", category: "upcoming" },
  { value: "completed", label: "Past stays", heading: "Past stays", category: "past" },
  { value: "cancelled", label: "Cancelled", heading: "Cancelled stays & no-shows", category: "cancelled" },
];

const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

export default async function MyReservationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireCustomerSession();
  const [reservations, raw, catalog] = await Promise.all([
    getGuestReservations(session.user.id),
    searchParams,
    getRoomCatalog().catch(() => []),
  ]);
  const query = first(raw.q)?.trim() ?? "";
  const requestedStatus = first(raw.status) ?? "all";
  const status = statusFilters.some((filter) => filter.value === requestedStatus) ? requestedStatus : "all";
  const requestedSort = first(raw.sort) ?? "recommended";
  const sort = ["recommended", "stay-oldest", "stay-newest", "booked-newest"].includes(requestedSort) ? requestedSort : "recommended";
  const visible = filterReservationHistory(reservations, { query, status, sort });
  const { rows: pageRows, ...pagination } = paginateTableRows(visible, Number(first(raw.page) ?? 1), 6);
  const [submittedDeposits, invoices] = await Promise.all([
    getGuestSubmittedDeposits(session.user.id, pageRows.filter(row => row.status === "pending").map(row => row.id)),
    getGuestHistoryInvoices(session.user.id, pageRows.map(row => row.id)),
  ]);
  const totals = groupReservations(reservations);
  const hasActiveFilters = Boolean(query || status !== "all" || sort !== "recommended");
  const activeFilter = statusFilters.find((filter) => filter.value === status)!;
  const groupedRows = groupReservations(pageRows);
  const sections = status === "all" && sort === "recommended"
    ? statusFilters.flatMap(({ heading, category }) => category && groupedRows[category].length
      ? [{ heading, rows: groupedRows[category] }] : [])
    : [{ heading: activeFilter.heading, rows: pageRows }];
  return (
    <div className="customer-reservations-page">
      <section className="customer-page-title split">
        <div>
          <h1>My reservations</h1>
          <p>Review your dates, manage a stay or find a past booking.</p>
        </div>
        <Link className="btn btn-accent" href="/account/find-room">Book another stay</Link>
      </section>

      <BookingHoldsSection userId={session.user.id} />

      {reservations.length === 0 ? (
        <HavenEmptyState
          variant="customer"
          icon={<CalendarDays />}
          title="No stays yet"
          body="Your reservations will appear here after a deposit is submitted."
          action={<Link className="btn btn-accent" href="/account/find-room">Find a room</Link>}
        />
      ) : (
        <>
          <ReservationHistoryToolbar
            key={`${query}:${status}:${sort}`}
            initialQuery={query}
            initialStatus={status}
            initialSort={sort}
            statusOptions={statusFilters.map((filter) => ({
              value: filter.value,
              label: filter.label,
              count: filter.category ? totals[filter.category].length : reservations.length,
            }))}
          />

          {visible.length === 0 ? (
            <HavenEmptyState
              variant="customer"
              icon={<Search />}
              title="No reservations match your search"
              body="Try another reference, room name, or reservation status."
              action={<Link className="btn btn-soft" href="/my-reservations">Clear filters</Link>}
            />
          ) : (
            <div className="customer-reservation-groups">
              {sections.map(({ heading, rows }) => (
                <section className="reservation-history-section" key={heading}>
                  <header><h2>{heading}</h2></header>
                  <div className="reservation-history-list">
                    {rows.map(reservation => (
                      <GuestReservationCard
                        key={reservation.id}
                        reservation={reservation}
                        invoice={invoices.get(reservation.id) ?? null}
                        submittedDeposit={submittedDeposits.get(reservation.id)}
                        groupSize={reservation.booking_group_id ? reservations.filter(other => other.booking_group_id === reservation.booking_group_id).length : undefined}
                        photos={catalog.find(room => room.name === reservation.room_type)?.photos}
                      />
                    ))}
                  </div>
                </section>
              ))}
              <ReservationHistoryFooter
                query={query}
                status={status}
                sort={sort}
                {...pagination}
                hasActiveFilters={hasActiveFilters}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
