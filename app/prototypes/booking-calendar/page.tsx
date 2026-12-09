import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BookingCalendarPrototype from "@/components/prototypes/booking-calendar-prototype";

export const metadata: Metadata = { title: "Booking Calendar Prototype | Haven Hotel Management" };

export default function BookingCalendarPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <BookingCalendarPrototype />;
}
