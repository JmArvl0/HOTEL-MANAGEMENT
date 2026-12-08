import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OwnerDashboardPrototype from "@/components/prototypes/owner-dashboard-prototype";

export const metadata: Metadata = { title: "Owner Dashboard Prototype | Haven Hotel Management" };

export default function OwnerDashboardPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <OwnerDashboardPrototype />;
}
