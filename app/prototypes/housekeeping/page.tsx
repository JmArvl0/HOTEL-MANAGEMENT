import type { Metadata } from "next";
import { notFound } from "next/navigation";
import HousekeepingPrototype from "@/components/prototypes/housekeeping-prototype";

export const metadata: Metadata = { title: "Housekeeping Readiness Prototype | Haven" };

export default function HousekeepingPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <HousekeepingPrototype />;
}
