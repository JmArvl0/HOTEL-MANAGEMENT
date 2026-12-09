import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TransportationPrototype from "@/components/prototypes/transportation-prototype";

export const metadata: Metadata = { title: "Transportation Prototype | Haven Hotel Management" };

export default function TransportationPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <TransportationPrototype />;
}
