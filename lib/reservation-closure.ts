type ReasonOption = { value: string; label: string };

export const closureReasons: Record<"cancelled" | "no_show", ReasonOption[]> = {
  cancelled: [
    { value: "change_of_plans", label: "Guest changed plans" },
    { value: "duplicate_booking", label: "Duplicate booking" },
    { value: "travel_disruption", label: "Travel disruption" },
    { value: "payment_issue", label: "Payment issue" },
    { value: "hotel_initiated", label: "Hotel-initiated cancellation" },
    { value: "other", label: "Other" },
  ],
  no_show: [
    { value: "no_arrival", label: "Guest did not arrive by the cutoff" },
    { value: "unable_to_contact", label: "Unable to contact the guest" },
    { value: "travel_disruption", label: "Travel disruption" },
    { value: "other", label: "Other" },
  ],
};

/** The stored reason: the chosen label with any note Front Desk added. */
export function closureReasonText(status: keyof typeof closureReasons, code: string | undefined, note: string | undefined) {
  const label = closureReasons[status].find(reason => reason.value === code)?.label;
  return label ? [label, note].filter(Boolean).join(" - ").slice(0, 500) : note;
}

/** A listed reason; "Other" needs its own words. */
export const closureReasonGiven = (status: keyof typeof closureReasons, code: string, note: string | undefined) =>
  closureReasons[status].some(reason => reason.value === code) && (code !== "other" || Boolean(note && note.length >= 3));
