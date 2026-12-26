import type { Metadata } from "next";
import { notFound } from "next/navigation";
import HousekeepingDashboardPrototype from "@/components/prototypes/housekeeping-dashboard-prototype";

export const metadata: Metadata = { title: "Housekeeping Dashboard Prototype | Haven" };

export default function HousekeepingDashboardPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <HousekeepingDashboardPrototype />;
}
