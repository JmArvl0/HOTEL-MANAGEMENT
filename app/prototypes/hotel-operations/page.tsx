import type { Metadata } from "next";
import { notFound } from "next/navigation";
import HotelOperationsPrototype from "@/components/prototypes/hotel-operations-prototype";

export const metadata: Metadata = { title: "Hotel Operations Prototype | Haven Hotel Management" };

export default function HotelOperationsPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <HotelOperationsPrototype />;
}
