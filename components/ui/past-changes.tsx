import type { ReactNode } from "react";
import { History } from "lucide-react";
import "./past-changes.css";

export type PastChange = { id: number | string; at: string; by: string; reason: string | null; what: ReactNode; icon: ReactNode };

const part = (at: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", ...options }).format(new Date(at));
/** "Dec 17, 8:05 AM" at the hotel, with the year once it is not this year. */
export function changeTime(at: string) {
  const year = part(at, { year: "numeric" }) !== part(new Date().toISOString(), { year: "numeric" });
  return `${part(at, { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) })}, ${part(at, { hour: "numeric", minute: "2-digit" })}`;
}

export function PastChanges({ changes }: { changes: PastChange[] }) {
  if (!changes.length) return <p className="past-changes-none"><History size={18} aria-hidden />No changes recorded yet.</p>;
  return <ol className="past-changes">{changes.map(change => <li key={change.id}><span aria-hidden="true">{change.icon}</span>
    <div><strong>{change.reason || "No reason recorded"}</strong><p>{change.what} by {change.by}</p><time dateTime={change.at}>{changeTime(change.at)}</time></div></li>)}</ol>;
}
