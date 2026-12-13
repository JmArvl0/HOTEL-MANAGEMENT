const STEPS = ["Select room", "Guest details", "Verify email", "Deposit"] as const;

/** Booking steps. Signed-in guests have already proved their email, so they skip that step. */
export function BookingProgress({ current, verifyEmail }: { current: typeof STEPS[number]; verifyEmail: boolean }) {
  const steps = STEPS.filter(step => verifyEmail || step !== "Verify email");
  const position = steps.indexOf(current);
  return <ol className="booking-progress" aria-label="Booking progress">
    {steps.map((step, index) => <li key={step} aria-current={index === position ? "step" : undefined} data-done={index < position || undefined}>
      <b>{index + 1}</b><span>{step}</span>
    </li>)}
  </ol>;
}
