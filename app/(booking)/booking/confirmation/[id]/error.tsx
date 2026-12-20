"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";
import { BookingLoadError } from "@/components/booking/booking-load-error";

export default function ConfirmationError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { reportClientError(error); }, [error]);
  return <main className="confirmation-stay"><BookingLoadError title="We couldn’t load your confirmation" message="Try again or check the reservation status in My reservations before submitting another payment." retry={retry} /></main>;
}
