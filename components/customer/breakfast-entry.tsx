import Link from "next/link";
import { Coffee, QrCode } from "lucide-react";
import { parseBreakfast } from "@/lib/breakfast";
import "./breakfast-pass.css";

export function BreakfastEntry({ id, snapshot, status }: { id: string; snapshot: unknown; status: string }) {
  const meal = parseBreakfast(snapshot);
  if (!meal) return null;
  const available = ["confirmed", "checked_in", "checked_out"].includes(status);
  return <section className="breakfast-entry" aria-label="Breakfast included with your stay">
    <Coffee aria-hidden size={23} />
    <div>
      <h2>Breakfast at {meal.venue}</h2>
      <p>{meal.guests} {meal.guests === 1 ? "guest" : "guests"} · {meal.mornings} {meal.mornings === 1 ? "morning" : "mornings"}{status === "pending" ? " · Available after confirmation" : ""}</p>
    </div>
    {available && <Link prefetch={false} href={`/my-reservations/${encodeURIComponent(id)}/breakfast`}><QrCode size={17} aria-hidden />View breakfast pass</Link>}
  </section>;
}
