import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AdminDashboardPrototype from "@/components/prototypes/admin-dashboard-prototype";

export const metadata: Metadata = { title: "Admin Dashboard Prototype | Haven Hotel Management" };

export default function AdminDashboardPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <AdminDashboardPrototype />;
}
