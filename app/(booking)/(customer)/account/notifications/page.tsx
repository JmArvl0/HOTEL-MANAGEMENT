import { GuestNotificationCenter } from "@/components/ui/haven-notifications";
import { requireCustomerSession } from "@/lib/customer-auth";
import { getCustomerNotifications } from "@/lib/notifications";

export default async function NotificationsPage() {
  const session = await requireCustomerSession();
  const initial = await getCustomerNotifications(session.user.id, 100);
  return <GuestNotificationCenter initial={initial} />;
}
