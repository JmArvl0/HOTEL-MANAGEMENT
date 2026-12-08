import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ManagerDashboardPrototype from "@/components/prototypes/manager-dashboard-prototype";

export const metadata: Metadata = { title: "Manager Dashboard Prototype | Haven Hotel Management" };

export default function ManagerDashboardPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <ManagerDashboardPrototype />;
}
