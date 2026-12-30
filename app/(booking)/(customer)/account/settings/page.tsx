import { GuestAccount } from "@/components/customer/guest-account";
import { requireCustomerSession } from "@/lib/customer-auth";

export default async function SettingsPage({ searchParams }: {
  searchParams: Promise<{ section?: string }>;
}) {
  const session = await requireCustomerSession();
  const { section } = await searchParams;
  const active = section === "photo" || section === "security" ? section : "preferences";
  return <GuestAccount name={session.user.name ?? ""} section={active} />;
}
