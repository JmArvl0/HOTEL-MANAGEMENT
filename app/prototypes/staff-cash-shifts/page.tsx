import type { Metadata } from "next";
import { notFound } from "next/navigation";
import StaffCashShiftsPrototype from "@/components/prototypes/staff-cash-shifts-prototype";

export const metadata: Metadata = { title: "Staff Cash & Shifts Preview | Haven Hotel" };

export default function Page() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <StaffCashShiftsPrototype />;
}
