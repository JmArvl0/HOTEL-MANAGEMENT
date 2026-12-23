import { redirect } from "next/navigation";
import { getAuthenticatedSession } from "@/lib/authorization";
import ManagerDashboardClient from "@/components/manager/manager-dashboard-client";
import AdminDashboardClient from "@/components/admin/admin-dashboard-client";
import OwnerDashboardClient from "@/components/owner/owner-dashboard-client";
import { housekeepingSection } from "@/config/role-navigation";
import { isRetiredRole } from "@/lib/permissions";

export default async function ManagerDashboardPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const session = await getAuthenticatedSession();
  if (!session) redirect("/login");
  if (session.user.role === "guest") redirect("/account");
  if (isRetiredRole(session.user.role)) redirect("/role-retired");
  if (session.user.role === "owner") return <OwnerDashboardClient user={session.user as typeof session.user & { role: "owner" }} sessionExpiresAt={session.sessionExpiresAt} signedInAt={session.signedInAt}/>;
  if (session.user.role === "admin") return <AdminDashboardClient user={session.user} sessionExpiresAt={session.sessionExpiresAt} signedInAt={session.signedInAt}/>;
  const initialSection = session.user.role === "housekeeping" ? housekeepingSection((await searchParams).view) : "overview";
  return <ManagerDashboardClient user={session.user} sessionExpiresAt={session.sessionExpiresAt} signedInAt={session.signedInAt} initialSection={initialSection}/>;
}
