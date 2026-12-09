import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuestManagementPrototype from "@/components/prototypes/guest-management-prototype";

export const metadata: Metadata = { title: "Guest Management Prototype | Haven Hotel Management" };

export default function GuestManagementPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <GuestManagementPrototype />;
}
