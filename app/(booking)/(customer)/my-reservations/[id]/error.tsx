"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";
import { BookingLoadError } from "@/components/booking/booking-load-error";

export default function ReservationError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { reportClientError(error); }, [error]);
  return <BookingLoadError title="We couldn’t load this reservation" message="Try again or go back to My reservations." retry={retry} />;
}
