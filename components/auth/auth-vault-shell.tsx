import Link from "next/link";
import { Headphones } from "lucide-react";
import { HavenLogo } from "@/components/ui/haven-logo";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import { KeyCardStage } from "./key-card";
import "./auth-vault.css";

/** One frame for every account screen: the form on the left, the room door and key card on the right. */
export async function AuthVaultShell({ stay, children }: {
  stay?: { card: React.ReactNode } | null;
  children: React.ReactNode;
}) {
  const { content: { identity } } = await getPublishedWebsiteContent();
  return (
    <KeyCardStage>
      <header className="haven-vault__header">
        <Link href="/" className="haven-vault__brand" aria-label={`${identity.name} home`}>
          <HavenLogo size={38} />
          <span>{identity.shortName}<small>Hotel &amp; Residences</small></span>
        </Link>
        <Link className="haven-vault__help" href="/#contact" aria-label="Contact Front Desk">
          <Headphones size={18} aria-hidden="true" /><span><span className="haven-vault__contact">Contact </span>Front Desk</span>
        </Link>
      </header>
      <main className="haven-vault__card">
        {stay?.card}
        {children}
      </main>
      <footer className="haven-vault__footer">
        <Link href="/">Back to Haven</Link>
        <Link href="/booking-policy">Booking policy</Link>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </KeyCardStage>
  );
}
