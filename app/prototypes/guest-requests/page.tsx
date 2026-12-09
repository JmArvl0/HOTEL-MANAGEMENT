import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuestRequestsPrototype from "@/components/prototypes/guest-requests-prototype";

export const metadata: Metadata = { title: "Guest Requests Prototype | Haven Hotel Management" };

export default function GuestRequestsPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <GuestRequestsPrototype />;
}
