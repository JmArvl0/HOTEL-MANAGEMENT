"use client";
import { BedDouble, ChevronRight, Search } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { RoomTypeBadge } from "@/components/ui/RoomTypeBadge";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { roomListStatus } from "@/lib/room-rack";
import type { RecordItem } from "@/lib/types";

const text = (value: unknown) => String(value ?? " ").replaceAll("_", " ");
const money = (value: unknown) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(Number(value || 0));

// Room status is updated through the dedicated departmental workflows.
export default function UnifiedRoomMatrix({ items, onView, housekeeping = false }: {
  items: RecordItem[];
  onView: (item: RecordItem) => void;
  housekeeping?: boolean;
}) {
  const page = useTablePagination(items);
  if (housekeeping) return (
    <div className="data-panel">
      {page.rows.length ? <ul className="hk-room-index" aria-label="Rooms">
        {page.rows.map(room => {
          const number = String(room.number ?? room.id);
          return <li key={room.id} className="hk-room-card">
            <div className="hk-room-card-heading">
              <span className="hk-shift-room-icon"><BedDouble size={21} aria-hidden="true" /></span>
              <div><h2>Room {number}</h2><p>{[room.floor != null ? `Floor ${room.floor}` : null, room.type].filter(Boolean).join(" · ")}</p></div>
            </div>
            <dl className="hk-room-states">
              <div><dt>Room status</dt><dd>{room.status ? <StatusBadge {...roomListStatus(room)} /> : "Unknown"}</dd></div>
              <div><dt>Housekeeping</dt><dd>{room.housekeeping ? <StatusBadge status={String(room.housekeeping)} /> : "Unknown"}</dd></div>
            </dl>
            <button type="button" className="hk-room-open" onClick={() => onView(room)} aria-label={`Room details for ${number}`}>
              Room details <ChevronRight size={17} aria-hidden="true" />
            </button>
          </li>;
        })}
      </ul> : <div className="empty">
        <Search />
        <h3>No rooms found</h3>
        <p>Try a different room number or clear the filters.</p>
      </div>}
      {page.pageCount > 1 && <TablePagination {...page} onPageChange={page.setPage} noun="rooms" />}
    </div>
  );

  return (
    <div className="data-panel">
      <div className="room-card-grid" aria-label="Rooms records">
        {items.map((item) => (
          <article
            key={item.id} className={`room-card ${roomListStatus(item).status}`} role="button" tabIndex={0}
            aria-label={`View room details for Room ${text(item.number)}`}
            onClick={() => onView(item)}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onView(item); } }}
          >
            <header>
              <b>Room {text(item.number)}</b>
              <StatusBadge status={roomListStatus(item).status} label={roomListStatus(item).label ?? text(item.status)} />
            </header>
            <RoomTypeBadge name={text(item.type)} colorKey={item.room_type_color == null ? null : String(item.room_type_color)} />
            <dl>
              <div><dt>Floor</dt><dd>{text(item.floor)}</dd></div>
              {item.rate != null && <div><dt>Rate</dt><dd>{money(item.rate)}</dd></div>}
              <div>
                <dt>Housekeeping</dt>
                <dd><StatusBadge status={String(item.housekeeping)} label={text(item.housekeeping)} /></dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
      {items.length === 0 && (
        <div className="empty">
          <Search />
          <h3>No records found</h3>
          <p>No matching operational records are available.</p>
        </div>
      )}
      <div className="table-footer">
        Showing {items.length} record{items.length !== 1 ? "s" : ""}
        <span>Room readiness is saved to the shared hotel database.</span>
      </div>
    </div>
  );
}
