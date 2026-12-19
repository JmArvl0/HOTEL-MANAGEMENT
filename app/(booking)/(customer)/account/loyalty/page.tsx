import Link from "next/link";
import { Sparkles } from "lucide-react";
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
          <p>Track your points, compare tiers and see what you can redeem.</p>
        </div>
        <Link href="/account/find-room" className="btn btn-accent customer-rewards-cta">
          <Sparkles size={14} aria-hidden="true" />
          <span>Book a stay</span>
        </Link>
      </section>
      <LoyaltyCardPanel />
    </div>
  );
}
