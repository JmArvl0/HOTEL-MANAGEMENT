import type { Session } from "next-auth";
import { getGuestProfile, getOwnedHold } from "@/lib/booking";
import type { TransportationPreferences } from "@/lib/transportation-display";

type HoldRow = NonNullable<Awaited<ReturnType<typeof getOwnedHold>>>;

/** What the guest details form starts with: the hold being edited, else the saved profile. */
export async function guestFormDefaults(session: Session | null, hold: HoldRow | null) {
  const profile = session ? await getGuestProfile(session.user.id, session.user.email) : null;
  const names = (session?.user.name ?? "").trim().split(/\s+/);
  return {
    defaults: hold ? {
      firstName: hold.first_name, lastName: hold.last_name, email: hold.email, mobile: hold.mobile,
      address: hold.address ?? "", nationality: hold.nationality ?? "", specialRequests: hold.special_requests ?? "",
    } : {
      firstName: profile?.first_name ?? names[0] ?? "", lastName: profile?.last_name ?? names.slice(1).join(" "),
      email: profile?.email ?? session?.user.email ?? "", mobile: profile?.phone ?? "",
      address: profile?.address ?? "", nationality: profile?.nationality ?? "", specialRequests: profile?.special_requests ?? "",
    },
    initialRequests: hold && Array.isArray(hold.request_options) ? hold.request_options as string[] : [],
    initialArrival: hold?.expected_arrival ?? "",
    initialTransport: hold ? hold.transportation_preferences as TransportationPreferences | null : null,
  };
}
