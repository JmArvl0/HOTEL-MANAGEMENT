import Link from "next/link";
import { BookingHeader } from "@/components/booking/booking-shell";
import "./not-found.css";

export default function NotFound() {
  return (
    <div className="booking-page">
      <BookingHeader />
      <main className="page-not-found">
        <h1>Page not found</h1>
        <p>The link may be old or mistyped. This doesn&rsquo;t change any booking you made. You can see your bookings in My reservations.</p>
        <div className="btn-row">
          <Link className="btn btn-accent" href="/">Go to Home</Link>
          <Link className="btn btn-soft" href="/my-reservations">My reservations</Link>
        </div>
      </main>
    </div>
  );
}
