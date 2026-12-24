import Link from "next/link";
import { SearchX } from "lucide-react";
import { HavenEmptyState } from "@/components/ui";

/** Shown inside the guest account when a booking, receipt or pass in the link isn't this guest's or doesn't exist. */
export default function CustomerNotFound() {
  return (
    <HavenEmptyState
      variant="customer"
      icon={<SearchX />}
      title="We can't find that in your account"
      body="The link may be old, or the booking may belong to another account. Open My reservations to see your bookings."
      action={<Link className="btn btn-accent" href="/my-reservations">My reservations</Link>}
    />
  );
}
