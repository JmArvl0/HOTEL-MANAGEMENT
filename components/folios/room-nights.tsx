import { ChevronDown } from "lucide-react";
import { formatPeso } from "@/lib/format";
import { nightsPosted, type RoomNight } from "@/lib/room-nights";
import "./room-nights.css";

const nightOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Room charges the night audit has posted for one stay. Hidden until the first night is posted. */
export function RoomNights({ nights, checkIn, checkOut }: { nights: RoomNight[]; checkIn: string; checkOut: string }) {
  if (!nights.length) return null;
  return <details className="room-nights">
    <summary><span>Room charges by night<small>{nightsPosted(nights.length, checkIn, checkOut)}</small></span><ChevronDown size={18} aria-hidden="true" /></summary>
    <p>These are already part of the stay total. Nothing is added to the balance.</p>
    <ul>{nights.map(night => <li key={night.date}><span>{nightOf(night.date)}</span><b>{formatPeso(night.amount)}</b></li>)}</ul>
  </details>;
}
