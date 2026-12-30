import Link from "next/link";
import { requireCustomerSession } from "@/lib/customer-auth";
import { supabase } from "@/lib/supabase";
import { ProfileWithSession, RetryProfile } from "@/components/account/account-forms";
import { GuestAccount } from "@/components/customer/guest-account";

export default async function ProfilePage() {
  const session = await requireCustomerSession();
  const [account, guests] = supabase ? await Promise.all([
    supabase.from("user_accounts").select("name,email").eq("id", session.user.id).single(),
    supabase.from("guests").select("phone,address,nationality").eq("user_account_id", session.user.id).limit(2),
  ]) : [{ data: null, error: true }, { data: null, error: true }];
  const unavailable = account.error || guests.error;
  const conflict = (guests.data?.length ?? 0) > 1;
  const profile = guests.data?.[0];
  const name = account.data?.name ?? session.user.name ?? "";
  return <GuestAccount name={name}>
    {unavailable || conflict ? <div className="index-issue">
      <p role="alert">{unavailable ? "Unable to load your profile." : "Multiple guest profiles are linked to your account. Ask Front Desk to check the link before editing."}</p>
      {unavailable ? <RetryProfile />
        : <Link href="/account/help#front-desk" className="btn btn-soft">Contact Front Desk</Link>}
    </div> : <ProfileWithSession session={session} defaults={{
      name, email: account.data?.email ?? session.user.email ?? "",
      mobile: profile?.phone ?? "", address: profile?.address ?? "", nationality: profile?.nationality ?? "",
    }} />}
  </GuestAccount>;
}
