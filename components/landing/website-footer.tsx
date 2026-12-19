import Image from "next/image";
import Link from "next/link";
import { ArrowUp, ArrowUpRight, Clock3, Mail, MapPin, Phone } from "lucide-react";
import { hotelDirections, type LocationHotel } from "@/lib/location-content";
import type { WebsiteContent } from "@/lib/website-content";
import { isDemoSocialLink, validSocialUrl } from "@/lib/website-social";
import { SocialIcon } from "./social-icon";
import { FooterGroup } from "./footer-group";
import "./website-footer.css";

export function WebsiteFooter({ content, hotel }: { content: WebsiteContent; hotel?: LocationHotel | null }) {
  const { identity, contact, isDemo, pageVisibility } = content;
  const social = content.socialLinks.filter(item => item.enabled && validSocialUrl(item.platform, item.url, isDemo));
  const directions = !isDemo && hotel?.status === "published" && !hotel.is_demo && hotel.verified_at ? hotelDirections(hotel) : null;
  const descriptor = identity.name.toLowerCase().startsWith(identity.shortName.toLowerCase())
    ? identity.name.slice(identity.shortName.length).trim() : identity.name;
  return <footer className="hotel-footer">
    <nav aria-label="Footer" className="hf-inner">
      <div className="hf-columns">
        <div className="hf-identity">
          <Link className="hf-brand" href="/" aria-label={identity.name}>
            <Image src="/haven-logo-small.png" width={56} height={58} alt="" unoptimized />
            <span>{identity.shortName}{descriptor && <span>{descriptor}</span>}</span>
          </Link>
          <p><MapPin size={17} aria-hidden="true" />{identity.district}, {identity.city}</p>
          {social.length > 0 && <div className="hf-social" role="group" aria-label="Social media">
            {social.map(link => {
              const label = isDemoSocialLink(link) ? link.platform + " homepage (demo)" : link.platform;
              return <a key={link.platform} href={link.url.trim()} target="_blank" rel="noopener noreferrer"
                aria-label={label + " (opens in a new tab)"} title={label}><SocialIcon platform={link.platform} /></a>;
            })}
          </div>}
        </div>
        <FooterGroup title="Explore">
          <Link href="/#stay">Rooms &amp; suites</Link>
          {pageVisibility.amenities && <Link href="/#amenities">Amenities &amp; dining</Link>}
          {pageVisibility.gallery && <Link href="/#gallery">Photo gallery</Link>}
          <Link href="/#how-to-go">Location</Link>
        </FooterGroup>
        <FooterGroup title="Your stay">
          <Link href="/#book">Book your stay</Link>
          <Link href="/my-reservations">My reservations</Link>
          {isDemo && <Link href="/account">My account</Link>}
          {!isDemo && <Link href="/booking-policy">Booking policy</Link>}
          {!isDemo && pageVisibility.faq && <Link href="/#faq">FAQ</Link>}
        </FooterGroup>
        {isDemo ? <FooterGroup title="Guest information">
          {pageVisibility.faq && <Link href="/#faq">FAQ</Link>}
          <Link href="/booking-policy">Booking policy</Link>
          <Link className="hf-directions" href="/booking/search">Check availability <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </FooterGroup> : <div className="hf-contact">
          <h2>Get in touch</h2>
          <div className="hf-links">
            <a href={"tel:" + contact.phone.replace(/[^+0-9]/g, "")}><Phone size={17} aria-hidden="true" />{contact.phone}</a>
            <a href={"mailto:" + contact.email}><Mail size={17} aria-hidden="true" />{contact.email}</a>
            <span><Clock3 size={17} aria-hidden="true" />Front Desk · {contact.frontDeskHours}</span>
            {directions ? <a className="hf-directions" href={directions} target="_blank" rel="noopener noreferrer">Get directions <ArrowUpRight size={16} aria-hidden="true" /></a>
              : <Link className="hf-directions" href="/#contact">Location &amp; contact <ArrowUpRight size={16} aria-hidden="true" /></Link>}
          </div>
        </div>}
      </div>
      <div className="hf-base">
        <small>© {new Date().getFullYear()} {identity.name}</small>
        {!isDemo && <Link href="/account">My account</Link>}
        <Link href="/privacy">Privacy</Link>
        <a href="#top">Back to top <ArrowUp size={16} aria-hidden="true" /></a>
      </div>
    </nav>
  </footer>;
}
