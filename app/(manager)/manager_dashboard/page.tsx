import { ProfilePhotoProvider } from "@/components/ui/profile-photo";
import { redirect } from "next/navigation";
import { getAuthenticatedSession } from "@/lib/authorization";
import ManagerDashboardClient from "@/components/manager/manager-dashboard-client";
import AdminDashboardClient from "@/components/admin/admin-dashboard-client";
import OwnerDashboardClient from "@/components/owner/owner-dashboard-client";
import { sectionFromView } from "@/config/role-navigation";
import { isRetiredRole } from "@/lib/permissions";

export default async function ManagerDashboardPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const session = await getAuthenticatedSession();
  if (!session) redirect("/login");
  if (session.user.role === "guest") redirect("/account");
  if (isRetiredRole(session.user.role)) redirect("/role-retired");
  const { user, signedInAt } = session;
  return <ProfilePhotoProvider viewerId={user.id}>
    {session.user.role === "owner"
      ? <OwnerDashboardClient user={user as typeof user & { role: "owner" }} sessionExpiresAt={session.sessionExpiresAt} signedInAt={signedInAt} />
      : session.user.role === "admin"
        ? <AdminDashboardClient user={user} sessionExpiresAt={session.sessionExpiresAt} signedInAt={signedInAt} />
        : <ManagerDashboardClient user={user} sessionExpiresAt={session.sessionExpiresAt} signedInAt={signedInAt} initialSection={sectionFromView(user.role, (await searchParams).view)} />}
  </ProfilePhotoProvider>;
}
