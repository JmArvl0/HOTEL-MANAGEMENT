import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import LoyaltyCardPanel from "@/components/customer/loyalty-card-panel";
import { requireCustomerSession } from "@/lib/customer-auth";

export default async function LoyaltyPage() {
  const session = await requireCustomerSession();

  return (
    <div className="customer-rewards-page">
      <header className="rw-heading">
        <h1>Haven Rewards</h1>
        <Link href="/account/find-room" className="btn btn-soft">
          <CalendarPlus size={17} aria-hidden="true" />
          <span>Book a stay</span>
        </Link>
      </header>
      <LoyaltyCardPanel guestName={session.user.name} />
    </div>
  );
}
