import { ArrowUpRight, ChevronDown, History } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import type { RecordItem } from "@/lib/types";
import "./room-assignment-history.css";

function day(value: unknown) {
  const date = String(value ?? "").slice(0, 10);
  return Number.isFinite(Date.parse(date + "T00:00:00Z")) ? formatStayDate(date) : "";
}

export function RoomAssignmentHistory({ assignments }: { assignments: RecordItem[] }) {
  return <details className="room-log">
    <summary><History size={17} aria-hidden />Room history<ChevronDown size={16} aria-hidden /></summary>
    <RoomAssignments assignments={assignments} />
  </details>;
}

export function RoomAssignments({ assignments }: { assignments: RecordItem[] }) {
  return <div className="room-log">
    {!assignments.length && <p>No room assignments yet.</p>}
    {assignments.map(item => {
      const dates = [day(item.check_in), day(item.check_out)].filter(Boolean).join(" – ");
      const status = String(item.status ?? "");
      return <article key={item.id}>
        <div>
          <strong>{item.room_number ? "Room " + item.room_number : item.room_id || "Room assignment"}</strong>
          {item.is_upgrade && <span><ArrowUpRight size={15} aria-hidden /> Upgrade</span>}
          {status && <StatusBadge status={status} label={status.replaceAll("_", " ")} />}
        </div>
        {dates && <small>{dates}</small>}
        {item.reason && <p>{item.reason}</p>}
        {item.assigned_at && <small>Assigned {formatHotelDateTime(String(item.assigned_at))}</small>}
        {item.released_at && <small>Released {formatHotelDateTime(String(item.released_at))}</small>}
      </article>;
    })}
  </div>;
}
