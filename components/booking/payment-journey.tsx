import { Check, CircleAlert, Clock3 } from "lucide-react";
import "./payment-journey.css";

type Step = "held" | "checkout" | "verification" | "confirmed" | "expired" | "checkoutExpired" | "review";

/** Only recorded milestones can appear done. A review or expiry never implies a payment. */
export function PaymentJourney({ step }: { step: Step }) {
  const labels = step === "expired" ? ["Room held", "Hold expired", "Find rooms"] :
    step === "checkoutExpired" ? ["Room held", "Checkout expired", "Find rooms"] :
    ["Room held", "Checkout", step === "review" ? "Under review" : "Verifying payment", "Confirmed"];
  const current = { held: 0, checkout: 1, verification: 2, confirmed: 3, expired: 1, checkoutExpired: 1, review: 2 }[step];
  return <div className="payment-journey">
    <ol aria-label="Booking progress">{labels.map((label, i) => {
      const done = i < current || step === "confirmed";
      const alert = i === current && (step === "expired" || step === "checkoutExpired" || step === "review");
      return <li key={label} data-state={done ? "done" : alert ? "alert" : i === current ? "current" : "upcoming"}
        aria-current={i === current ? "step" : undefined}>
        <span aria-hidden="true">{done ? <Check size={16} /> : alert ? <CircleAlert size={16} /> : i === current ? <Clock3 size={16} /> : i + 1}</span>
        {label}
      </li>;
    })}</ol>
  </div>;
}
