"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ChevronDown, Clock3 } from "lucide-react";
import "./guest-support.css";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { MyStayCard, type MyStayCardData } from "./my-stay-card";
import { SideSlip } from "@/components/ui/modal-parts";

type Hold = {
  token: string;
  /** Rooms booked together share one hold, so releasing one releases all. */
  rooms?: number;
  roomType: string;
  roomNumber: string | null;
  dates: string;
  expiresAt: string;
  expiryLabel: string;
  stay?: MyStayCardData;
  preferences?: string[];
};

export function ActiveBookingHolds({ holds, featured = false }: { holds: Hold[]; featured?: boolean }) {
  const router = useRouter();
  const dialogs = useActionDialogs();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [released, setReleased] = useState<string[]>([]);
  const visible = holds.filter((hold) => !released.includes(hold.token));
  useEffect(() => {
    if (!holds.length) return;
    const expiries = holds.filter((hold) => !released.includes(hold.token)).map((hold) => new Date(hold.expiresAt).getTime());
    if (!expiries.length) return;
    const remaining = Math.min(...expiries) - Date.now();
    const timer = setTimeout(() => router.refresh(), Math.max(0, remaining) + 200);
    return () => clearTimeout(timer);
  }, [holds, released, router]);
  if (!visible.length) return null;

  async function release(hold: Hold) {
    const confirmed = await dialogs.askConfirm({
      title: Number(hold.rooms) > 1 ? `Release all ${hold.rooms} rooms?` : "Release this room hold?",
      message: Number(hold.rooms) > 1 ? "All rooms in this booking will become available for other guests to book." : "The room will become available for other guests to book.",
      aside: <SideSlip title={hold.roomType} sub={hold.dates} lines={[{ label: Number(hold.rooms) > 1 ? `${hold.rooms} rooms` : "1 room", value: "On hold", hot: true }]} />,
      confirmText: "Release hold",
      cancelText: "Keep hold",
      variant: "danger",
    });
    if (!confirmed) return;
    setBusy(hold.token);
    setError("");
    try {
      const response = await fetchPublic(`/api/booking/holds/${hold.token}`, { method: "DELETE" });
      if (!response.ok) {
        const body = await readResponse(response).catch(() => ({}));
        setError(userMessage(body.error, "We couldn't confirm whether the hold was released. Refresh your bookings to check its status."));
        if (response.status === 409) router.refresh();
        return;
      }
      setReleased((tokens) => [...tokens, hold.token]);
      router.refresh();
    } catch {
      setError("We couldn't confirm whether the hold was released. Refresh your bookings to check its status.");
    } finally {
      setBusy(null);
    }
  }

  if (featured) return <section className="my-stay-holds" aria-label="Bookings in progress">
    {visible.map((hold) => hold.stay && <MyStayCard key={hold.token} stay={hold.stay}>
      <button type="button" className="my-stay-release" disabled={busy !== null} onClick={() => void release(hold)}>{busy === hold.token ? "Releasing…" : "Release hold"}</button>
    </MyStayCard>)}
    {error && <p role="alert">{error}</p>}{dialogs.view}
  </section>;

  return (
    <section className="guest-holds" aria-label="Bookings in progress">
      <h2>Bookings in progress</h2>
      <ul>
        {visible.map((hold) => (
          <li key={hold.token}>
            <div>
              <h3>{hold.roomType}{hold.roomNumber ? ` · Room ${hold.roomNumber}` : ""}</h3>
              <p>{hold.dates}</p>
              <p className="guest-hold-expiry"><Clock3 size={16} aria-hidden="true" /><span>Held until <time dateTime={hold.expiresAt}>{hold.expiryLabel}</time> (hotel time)</span></p>
              {!!hold.preferences?.length && <details>
                <summary>Saved preferences <ChevronDown size={16} aria-hidden="true" /></summary>
                <ul>{hold.preferences.map((preference, index) => <li key={index}>{preference}</li>)}</ul>
                <p>The hotel receives these requests after booking confirmation. Availability may vary.</p>
              </details>}
            </div>
            <div className="guest-hold-actions">
              <Link className="btn btn-accent" href={`/booking/review/${hold.token}`}>Resume booking <ArrowRight size={15} aria-hidden="true" /></Link>
              <button type="button" className="btn btn-soft" disabled={busy !== null} onClick={() => void release(hold)}>
                {busy === hold.token ? "Releasing…" : "Release hold"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
      {dialogs.view}
    </section>
  );
}
