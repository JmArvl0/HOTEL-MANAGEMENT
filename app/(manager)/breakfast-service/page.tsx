import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedSession } from "@/lib/authorization";
import { BreakfastServiceForm } from "@/components/customer/breakfast-service-form";
import "@/components/manager/staff-inbox.css";
import "@/components/customer/breakfast-service.css";

export default async function BreakfastServicePage() {
  const session = await getAuthenticatedSession();
  if (!session) redirect("/login");
  if (!["front_desk", "manager"].includes(session.user.role)) redirect("/manager_dashboard");
  return <main className="breakfast-service">
    <div className="si-workspace">
      <Link className="si-button bs-back" href="/manager_dashboard"><ArrowLeft size={16} aria-hidden="true" />Back to hotel workspace</Link>
      <header className="si-title"><div>
        <small>Front office</small>
        <h1>Breakfast service</h1>
        <p>Check the guest’s breakfast pass, then record how many meals were served.</p>
      </div></header>
      <BreakfastServiceForm />
    </div>
  </main>;
}
