import type { RoomPriceTerms as Terms } from "@/lib/public-booking-information";

/** Tax and cancellation lines under a guest room price; shares the deposit line's style. */
export function RoomPriceTerms({ terms }: { terms?: Terms }) {
  if (!terms) return null;
  return <>
    {terms.taxes && <small className="room-deposit-estimate">{terms.taxes}</small>}
    {terms.cancellation && <small className="room-deposit-estimate">{terms.cancellation}</small>}
  </>;
}
