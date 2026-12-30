"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";
import { BookingLoadError } from "@/components/booking/booking-load-error";

export default function GuideError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { reportClientError(error); }, [error]);
  return <BookingLoadError title="We couldn’t load your stay guide"
    message="Check your connection and try again, or open your reservation for arrival details." retry={retry} />;
}
