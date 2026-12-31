import { PaymentJourney } from "@/components/booking/payment-journey";

export function StayProgress({ stage }: { stage: "held" | "payment" | "verification" | "confirmed" }) {
  return <PaymentJourney step={stage === "payment" ? "checkout" : stage} />;
}
