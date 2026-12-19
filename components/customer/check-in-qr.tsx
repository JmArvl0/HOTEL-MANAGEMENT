"use client";

import Image from "next/image";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useEffect, useState } from "react";
import { QrCode } from "lucide-react";
import { DownloadMenu } from "@/components/ui/download-menu";
import { HavenSkeleton } from "@/components/ui/haven-skeleton";

/**
 * Guest-facing Digital Express Pass: the stay QR presented as a full-width
 * ticket strip directly below the reservation hero (QR, description, action —
 * collapsed to a centred card on narrow screens), in the same slot the
 * expired notice uses. Fetched from the server each time the
 * reservation page opens — the endpoint is idempotent, so every view renders
 * the SAME stable code for the active reservation/stay. The QR contains only
 * an opaque token, no personal data — and presenting it at the Front Desk
 * merely opens the standard workflow. All check-in rules still apply.
 * Validity follows the stay lifecycle, not a countdown: it stays usable until
 * the stay is completed or the reservation is otherwise closed.
 */
export function CheckInQr({ reservationId, confirmationNumber, checkedIn = false }: { reservationId: string; confirmationNumber?: string; checkedIn?: boolean }) {
  const [qr, setQr] = useState<{ dataUrl: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchPublic(`/api/qr/reservation/${reservationId}`, { cache: "no-store" })
      .then((response) => (response.ok ? readResponse(response) : Promise.reject(new Error("unavailable"))))
      .then((body) => { if (!cancelled && body?.data) setQr(body.data); else if (!cancelled) setFailed(true); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [reservationId]);

  if (failed) return <aside id="express-pass" tabIndex={-1} className="customer-checkin-qr" role="status">
    <h3>Digital Express Pass unavailable</h3>
    <p className="customer-checkin-qr-note">Refresh to try again, or show your booking reference at the front desk.</p>
  </aside>;
  if (!qr) {
    return (
      <div id="express-pass" tabIndex={-1} className="customer-checkin-qr customer-checkin-qr-strip" aria-busy="true">
        <div className="customer-checkin-qr-figure customer-checkin-qr-skeleton">
          <HavenSkeleton width={176} height={176} radius={12} />
        </div>
        <div className="customer-checkin-qr-copy customer-checkin-qr-skeleton">
          <HavenSkeleton width={120} height={9} radius={999} /> <HavenSkeleton width={80} height={9} radius={999} /> <small>Preparing your check-in QR…</small>
        </div>
      </div>
    );
  }

  // The QR is stable for the whole stay, so the file is a snapshot of the
  // code shown — it stays scannable until the stay is completed or closed.
  const download = () => {
    const link = document.createElement("a");
    link.href = qr.dataUrl;
    link.download = `haven-check-in-${confirmationNumber ?? "qr"}.png`;
    link.click();
  };

  return (
    <div id="express-pass" tabIndex={-1} className="customer-checkin-qr customer-checkin-qr-strip">
      <div className="customer-checkin-qr-figure">
        <Image unoptimized loading="eager" src={qr.dataUrl} alt={confirmationNumber ? `Reservation QR for ${confirmationNumber}` : "HAVEN reservation QR code"} width={160} height={160} />
      </div>
      <div className="customer-checkin-qr-copy">
        <div className="customer-checkin-qr-head">
          <h3><QrCode size={13} aria-hidden="true" /> Digital Express Pass</h3>
          <p className="customer-checkin-qr-hotel">HAVEN Hotel &amp; Residences</p>
        </div>
        <p className="customer-checkin-qr-scan">{checkedIn ? "Show at the front desk" : "Scan at front desk or kiosk"}</p>
        <p className="customer-checkin-qr-note">{checkedIn ? "Your pass stays active until checkout or closure." : "Keep this code for your stay. Staff verify ID and any balance due in person."}</p>
      </div>
      <div className="customer-checkin-qr-action">
        <p className="customer-checkin-qr-status"><i aria-hidden="true" /> {checkedIn ? "Stay in progress" : "Ready for Express Check-In"}</p>
        <DownloadMenu label="Download QR" actions={[{ value: "png", label: "PNG image", run: download }]} />
        {!checkedIn && <a className="btn btn-soft" href="/checkin/kiosk">Use Express kiosk</a>}
      </div>
    </div>
  );
}

/**
 * Terminal reservation state: the stay's QR is permanently inactive and no
 * replacement can be issued. Rendered instead of CheckInQr — never alongside
 * a generate/regenerate affordance. Full-width band, not a pass card.
 */
export function CheckInQrExpired({ completed }: { completed: boolean }) {
  return (
    <div className="customer-checkin-qr customer-checkin-qr-band">
      <div className="customer-checkin-qr-head">
        <h3><QrCode size={15} aria-hidden="true" /> QR expired</h3>
        <p>{completed ? "This stay has been completed." : "This reservation is closed — its QR is permanently inactive and cannot be reissued."}</p>
      </div>
    </div>
  );
}
