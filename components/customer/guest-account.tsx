import Link from "next/link";
import { ShieldCheck, UserRound } from "lucide-react";
import type { ReactNode } from "react";

const sections = [
  { id: "profile", title: "My Profile", icon: UserRound, hint: "Keep your contact details up to date for reservations and arrivals." },
  { id: "settings", title: "Security", icon: ShieldCheck, hint: "Manage your password and notification sound." },
] as const;

export function GuestAccount({ section, children }: {
  section: typeof sections[number]["id"];
  children: ReactNode;
}) {
  const current = sections.find(item => item.id === section)!;
  return (
    <div className="guest-account">
      <header className="customer-page-title"><h1>My account</h1></header>
      <div className="guest-account-layout">
        <nav aria-label="Account sections">
          {sections.map(({ id, title, icon: Icon }) => (
            <Link key={id} href={`/account/${id}`} aria-current={id === section ? "page" : undefined}>
              <Icon size={18} aria-hidden="true" />{title}
            </Link>
          ))}
        </nav>
        <section className="customer-profile-card" aria-labelledby="account-section">
          <h2 id="account-section">{current.title}</h2>
          <p>{current.hint}</p>
          {children}
        </section>
      </div>
    </div>
  );
}
