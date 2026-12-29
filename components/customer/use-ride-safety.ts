"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { FleetRideSafety } from "@/lib/fleet-safety";

/** Car, driver and Fleet's tracking link, refreshed while the page is visible. */
export function useRideSafety(requestId: string, active: boolean, signature: string | undefined, onChange: () => void) {
  const [rides, setRides] = useState<FleetRideSafety[]>([]);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const seen = useRef(signature);
  const changed = useRef(onChange);
  useEffect(() => { seen.current = signature; changed.current = onChange; });

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let controller: AbortController | undefined;
    async function refresh() {
      if (document.hidden) return;
      controller?.abort(); controller = new AbortController();
      try {
        const response = await fetchPublic(`/api/account/transportation/${requestId}/ride-safety`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Unavailable");
        const body = await readResponse(response);
        if (disposed) return;
        setRides(body.rides ?? []); setError(false); setNow(Date.now());
        if (seen.current && body.signature && body.signature !== seen.current) { seen.current = body.signature; changed.current(); }
      } catch (e) {
        // Never leave an old plate number on screen as if it were current.
        if (!disposed && !(e instanceof Error && e.name === "AbortError")) { setRides([]); setError(true); setNow(Date.now()); }
      }
    }
    const saved = (event: Event) => { if ((event as CustomEvent).detail === requestId) void refresh(); };
    const focused = () => { void refresh(); };
    void refresh();
    const timer = window.setInterval(focused, 30000);
    window.addEventListener("focus", focused);
    document.addEventListener("visibilitychange", focused);
    window.addEventListener("haven-ride-details-updated", saved);
    return () => { disposed = true; controller?.abort(); clearInterval(timer); window.removeEventListener("focus", focused); document.removeEventListener("visibilitychange", focused); window.removeEventListener("haven-ride-details-updated", saved); };
  }, [requestId, active]);

  const share = useCallback(async (ride: FleetRideSafety) => {
    if (!ride.trackingUrl || !(Date.parse(ride.trackingExpiresAt ?? "") > Date.now())) { setNow(Date.now()); setMessage("This tracking link expired. Wait for Fleet to provide a fresh link."); return; }
    setMessage("");
    try {
      if (navigator.share) {
        await navigator.share({ title: "My Haven ride", text: ride.plateNumber ? `Follow my ride. Vehicle plate: ${ride.plateNumber}.` : "Follow my ride.", url: ride.trackingUrl });
        setMessage("Share sheet opened.");
      } else {
        await navigator.clipboard.writeText(ride.trackingUrl);
        setMessage("Tracking link copied. Share it with someone you trust.");
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setMessage("Unable to share here. Open Track with Fleet and copy the address from your browser.");
    }
  }, []);
  return { rides, error, message, now, share };
}
