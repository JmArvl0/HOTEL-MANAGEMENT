import Link from "next/link";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { Settings, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import "./guest-account.css";

const sections = [
  { id: "profile", title: "My Profile", icon: UserRound },
  { id: "settings", title: "Settings", icon: Settings },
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
            <div className="guest-profile-heading">
              <Link href="/account/settings" aria-label="Manage profile photo in Settings">
                <ProfilePhoto self size={56} />
              </Link>
              <div>
                <h2 id="account-section">Personal details</h2>
                <p>Used for bookings and arrival updates.</p>
              </div>
            </div>
            {children}
          </section>
        ) : children}
      </div>
    </div>
  );
}
