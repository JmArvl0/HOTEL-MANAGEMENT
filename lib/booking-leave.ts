export const BOOKING_LEAVE_EVENT = "haven:booking-leave";

/** Runs `go` now, or lets an unsaved booking form ask first and run it once the guest agrees. */
export function leaveBooking(go: () => void) {
  if (window.dispatchEvent(new CustomEvent(BOOKING_LEAVE_EVENT, { cancelable: true, detail: go }))) go();
}
