import Link from "next/link";
import { ShieldCheck, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import "./guest-account.css";

const sections = [
  { id: "profile", title: "My Profile", icon: UserRound },
  { id: "settings", title: "Security", icon: ShieldCheck },
] as const;

export function GuestAccount({ section, children }: {
  section: typeof sections[number]["id"];
  children: ReactNode;
}) {
  return (
    <div className="guest-account">
      <header className="customer-page-title"><h1>My account</h1></header>
      <div className="guest-account-layout" data-section={section}>
        <nav aria-label="Account sections">
          {sections.map(({ id, title, icon: Icon }) => (
            <Link key={id} href={`/account/${id}`} aria-current={id === section ? "page" : undefined}>
              <Icon size={18} aria-hidden="true" />{title}
            </Link>
          ))}
        </nav>
        {section === "profile" ? (
          <section className="customer-profile-card" aria-labelledby="account-section">
            <h2 id="account-section">Personal details</h2>
            <p>Used for future bookings and arrival updates.</p>
            {children}
          </section>
        ) : children}
      </div>
    </div>
  );
}
