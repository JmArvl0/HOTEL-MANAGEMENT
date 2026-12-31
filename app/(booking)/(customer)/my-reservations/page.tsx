import { ReservationHistory, type HistoryStay } from "@/components/customer/reservation-history";
import { roomPhotosFor } from "@/lib/room-images";
import { roomOfGroup } from "@/lib/group-booking";
import Link from "next/link";
import { CalendarDays, Search } from "lucide-react";
import { HavenEmptyState } from "@/components/ui";
import { ReservationHistoryFooter } from "@/components/customer/reservation-history-footer";
import { ReservationHistoryToolbar } from "@/components/customer/reservation-history-toolbar";
import { getGuestReservations, getRoomCatalog, hotelToday } from "@/lib/booking";
import {
  filterReservationHistory,
  getGuestHistoryInvoices,
  getGuestSubmittedDeposits,
  groupReservations,
  guestFolioAmounts,
  type ReservationCategory,
  type ReservationHistoryStatus,
} from "@/lib/customer";
import { requireCustomerSession } from "@/lib/customer-auth";
import { BookingHoldsSection } from "@/components/customer/booking-holds-section";
import { paginateTableRows } from "@/lib/table-pagination";

const statusFilters: { value: ReservationHistoryStatus; label: string; category?: ReservationCategory }[] = [
  { value: "all", label: "All" },
  { value: "current", label: "Current", category: "current" },
  { value: "upcoming", label: "Upcoming", category: "upcoming" },
  { value: "completed", label: "Past", category: "past" },
  { value: "cancelled", label: "Cancelled", category: "cancelled" },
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
  const today = hotelToday();
  const visible = filterReservationHistory(reservations, { query, status, sort }, today);
  const { rows: pageRows, ...pagination } = paginateTableRows(visible, Number(first(raw.page) ?? 1), 6);
  const [submittedDeposits, invoices] = await Promise.all([
    getGuestSubmittedDeposits(session.user.id, pageRows.filter(row => row.status === "pending").map(row => row.id)),
    getGuestHistoryInvoices(session.user.id, pageRows.map(row => row.id)),
  ]);
  const totals = groupReservations(reservations, today);
  const hasActiveFilters = Boolean(query || status !== "all" || sort !== "recommended");
  const sizeByGroup = new Map<string, number>();
  for (const { booking_group_id: group } of reservations) {
    if (group) sizeByGroup.set(group, (sizeByGroup.get(group) ?? 0) + 1);
  }
  const covers = new Map(catalog.map(type => [type.name, type.photos.find(photo => photo.trim())]));
  const pageIds = new Set(pageRows.map(row => row.id));
  // Calendar dates span every match. Keep the invoice and deposit reads bounded
  // to this page, and never serialize raw guest, payment or policy records.
  const stays: HistoryStay[] = visible.map(row => {
    const onPage = pageIds.has(row.id);
    const cover = covers.get(row.room_type);
    const size = row.booking_group_id && sizeByGroup.get(row.booking_group_id);
    const amounts = onPage ? guestFolioAmounts({ ...row, invoice: invoices.get(row.id) ?? null }) : null;
    return {
      id: row.id,
      reference: row.confirmation_number || row.id,
      room: row.room_type,
      roomNumber: ["checked_in", "checked_out"].includes(row.status) && row.room_number ? String(row.room_number) : null,
      guests: row.guests,
      group: size && size > 1 && row.group_position ? roomOfGroup(row.group_position, size) : null,
      arrival: row.check_in,
      departure: row.check_out,
      status: row.status,
      photo: cover || roomPhotosFor([], row.room_type, { localSamples: true })[0],
      sample: !cover,
      summary: amounts && {
        total: amounts.total,
        balance: amounts.balance,
        closed: amounts.closed,
        submitted: submittedDeposits.get(row.id) ?? null,
      },
    };
  });
  return (
    <ReservationHistory
      today={today} stays={stays} page={pagination.page}
      holds={<BookingHoldsSection userId={session.user.id} catalog={catalog} />}
      toolbar={reservations.length > 0 && (
        <ReservationHistoryToolbar
          key={`${query}:${status}:${sort}`}
          initialQuery={query}
          initialStatus={status}
          initialSort={sort}
          statusOptions={statusFilters.map(filter => ({
            value: filter.value,
            label: filter.label,
            count: filter.category ? totals[filter.category].length : reservations.length,
          }))}
        />
      )}
      empty={!reservations.length ? (
        <HavenEmptyState variant="customer" icon={<CalendarDays />} title="No stays yet"
          body="Your first reservation will appear here."
          action={<Link className="btn btn-accent" href="/account/find-room">Find a room</Link>} />
      ) : !visible.length && (
        <HavenEmptyState variant="customer" icon={<Search />} title="No matching reservations"
          body="Try another reference, room or guest name."
          action={<Link className="btn btn-soft" href="/my-reservations">Clear filters</Link>} />
      )}
      footer={(pagination.pageCount > 1 || hasActiveFilters) && (
        <ReservationHistoryFooter query={query} status={status} sort={sort}
          {...pagination} hasActiveFilters={hasActiveFilters} />
      )}
    />
  );
}
