import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ManagerCommandCenterPrototype from "@/components/prototypes/manager-command-center-prototype";

export const metadata: Metadata = { title: "Manager Command Center Prototype | Haven Hotel Management" };

export default function ManagerCommandCenterPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <ManagerCommandCenterPrototype />;
}
