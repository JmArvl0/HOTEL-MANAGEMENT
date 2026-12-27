import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import LoyaltyCardPanel from "@/components/customer/loyalty-card-panel";
import { requireCustomerSession } from "@/lib/customer-auth";

export default async function LoyaltyPage() {
  await requireCustomerSession();

  return (
    <div className="customer-rewards-page">
      <section className="customer-page-title split customer-rewards-hero">
        <div>
          <p className="eyebrow">Haven Rewards</p>
          <h1>Haven Rewards</h1>
          <p>See what your points are worth, and where they came from.</p>
        </div>
        <Link href="/account/find-room" className="btn btn-accent customer-rewards-cta">
          <CalendarPlus size={14} aria-hidden="true" />
          <span>Book a stay</span>
        </Link>
      </section>
      <LoyaltyCardPanel />
    </div>
  );
}
