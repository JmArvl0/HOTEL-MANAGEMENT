import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PredictiveAnalyticsPrototype from "@/components/prototypes/predictive-analytics-prototype";

export const metadata: Metadata = { title: "Predictive Analytics Prototype | Haven Hotel Management" };

export default function PredictiveAnalyticsPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PredictiveAnalyticsPrototype />;
}
