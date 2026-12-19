import type { ChangeEventHandler } from "react";
import { CalendarDays, CircleCheckBig } from "lucide-react";
import Link from "next/link";

export type ServiceStay = {
  id: string;
  confirmation_number: string | null;
  room_type: string;
  check_in?: string;
  check_out?: string;
  room_number?: string | null;
  status?: string;
};

const dates = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

function stayParts(stay: ServiceStay) {
  const room = stay.status === "checked_in" && stay.room_number ? `Room ${stay.room_number} · ` : "";
  const range = stay.check_in && stay.check_out
    ? dates.formatRange(new Date(stay.check_in), new Date(stay.check_out))
    : "";
  return { title: room + stay.room_type, range, reference: stay.confirmation_number ?? stay.id };
}

export function stayLabel(stay: ServiceStay) {
  const { title, range, reference } = stayParts(stay);
  return [title, range, reference].filter(Boolean).join(" · ");
}

function StayIdentity({ stay }: { stay: ServiceStay }) {
  const { title, range, reference } = stayParts(stay);
  return (
    <span className="guest-stay-identity">
      <strong>{title}</strong>
      <small>{range && <span>{range}</span>}<span>{reference}</span></small>
    </span>
  );
}

// A scoped link supplies exactly one stay. An ambiguous choice requires guest input.
export function initialServiceStay(stays: ServiceStay[]) {
  if (stays.length === 1) return stays[0].id;
  const current = stays.filter(stay => stay.status === "checked_in");
  return current.length === 1 ? current[0].id : "";
}

export function ServiceScope({ stay, href }: { stay: ServiceStay; href: string }) {
  return (
    <div className="guest-service-scope">
      <Link href={`/my-reservations/${stay.id}`}><CalendarDays size={17} aria-hidden="true" /><StayIdentity stay={stay} /></Link>
      <Link href={href}>All stays</Link>
    </div>
  );
}

export function ServiceStayField({ stays, selected, onChange }: {
  stays: ServiceStay[];
  selected?: ServiceStay;
  onChange: ChangeEventHandler<HTMLSelectElement>;
}) {
  if (stays.length === 1 && selected) {
    return <p className="guest-service-stay">
      <input type="hidden" name="reservationId" value={selected.id} />
      <CalendarDays size={18} aria-hidden="true" /><StayIdentity stay={selected} />
    </p>;
  }
  return (
    <label className="guest-service-choice">Reservation
      <select name="reservationId" required value={selected?.id ?? ""} onChange={onChange}>
        <option value="" disabled>Choose a stay</option>
        {stays.map(stay => <option value={stay.id} key={stay.id}>{stayLabel(stay)}</option>)}
      </select>
      {selected && <small className="guest-service-selected">{stayLabel(selected)}</small>}
    </label>
  );
}

export function ServiceSubmitted({ stay, title, detail }: { stay: ServiceStay; title: string; detail: string }) {
  return (
    <div className="cgr-submit-success guest-service-sent" role="status">
      <CircleCheckBig size={32} aria-hidden="true" />
      <h3>{title}</h3>
      <StayIdentity stay={stay} />
      <p>{detail}</p>
    </div>
  );
}
