import Link from "next/link";
import { ChevronRight, Headset, Mail, Phone } from "lucide-react";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import "./guest-support.css";

export async function FrontDeskSupport({ showHelp = true }: { showHelp?: boolean }) {
  const { content, unavailable } = await getPublishedWebsiteContent();
  const available = !unavailable && (content.isDemo || content.clientInformationReviewed);
  return <aside id="front-desk" tabIndex={-1} className="guest-contact" aria-label="Front Desk assistance">
    <div>
      <h2><Headset size={20} aria-hidden="true" />Front Desk</h2>
      {available ? <p>{content.contact.frontDeskHours}{content.isDemo && " · Demo contact details"}</p>
        : <p>Contact details are unavailable. Check the hotel’s contact page before you travel.</p>}
    </div>
    {available && <div className="guest-contact-actions">
      <a href={`tel:${content.contact.phone.replace(/[^+\d]/g, "")}`}><Phone size={16} aria-hidden="true" />{content.contact.phone}</a>
      <a href={`mailto:${content.contact.email}`}><Mail size={16} aria-hidden="true" />Email Front Desk</a>
    </div>}
    {showHelp && <Link href="/account/help">Booking & payment help <ChevronRight size={16} aria-hidden="true" /></Link>}
  </aside>;
}
