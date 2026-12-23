import { Minus, Plus } from "lucide-react";
import "./guest-seats.css";

/** Guests in one room as dots, one for each place, with minus and plus. Shared by guests and Front Desk. */
export function GuestSeats({ label, guests, capacity, canAdd, canRemove, onMove }: {
  label: string; guests: number; capacity: number; canAdd: boolean; canRemove: boolean; onMove: (step: 1 | -1) => void;
}) {
  return <div className="guest-seats" role="group" aria-label={`Guests in ${label}`}>
    <button type="button" aria-label={`Fewer guests in ${label}`} disabled={!canRemove} onClick={() => onMove(-1)}><Minus size={17} aria-hidden="true" /></button>
    <span aria-hidden="true">{Array.from({ length: capacity }, (_, place) => <i key={place} data-filled={place < guests || undefined} />)}</span>
    <button type="button" aria-label={`More guests in ${label}`} disabled={!canAdd} onClick={() => onMove(1)}><Plus size={17} aria-hidden="true" /></button>
  </div>;
}
