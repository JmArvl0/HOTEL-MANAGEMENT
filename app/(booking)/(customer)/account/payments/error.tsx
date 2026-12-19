"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";
import { BookingLoadError } from "@/components/booking/booking-load-error";

export default function PaymentsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { reportClientError(error); }, [error]);
  return <BookingLoadError title="We couldn’t load Payments & Folio" message="Try again to see your payment and balance details." retry={retry} />;
}
