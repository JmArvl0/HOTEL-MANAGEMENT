import Link from "next/link";
import { ChevronRight, Headset, Mail, Phone } from "lucide-react";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import "./guest-support.css";

type Publication = Awaited<ReturnType<typeof getPublishedWebsiteContent>>;

/** Never send fallback or unreviewed contact details to the client. */
export function publishedDesk({ content, unavailable }: Publication) {
  if (unavailable || !(content.isDemo || content.clientInformationReviewed)) return null;
  const { phone, email, frontDeskHours } = content.contact;
  return { phone, email, hours: frontDeskHours, demo: content.isDemo };
}

export async function FrontDeskSupport({ showHelp = true, website }: { showHelp?: boolean; website?: Publication }) {
  const desk = publishedDesk(website ?? await getPublishedWebsiteContent());
  return <aside id="front-desk" tabIndex={-1} className="guest-contact" aria-label="Front Desk assistance">
    <div>
      <h2><Headset size={20} aria-hidden="true" />Front Desk</h2>
      {desk ? <p>{desk.hours}{desk.demo && " · Demo contact details"}</p>
        : <p>Contact details are unavailable. Check the hotel’s contact page before you travel.</p>}
    </div>
    {desk && <div className="guest-contact-actions">
      <a href={`tel:${desk.phone.replace(/[^+\d]/g, "")}`}><Phone size={16} aria-hidden="true" />{desk.phone}</a>
      <a href={`mailto:${desk.email}`}><Mail size={16} aria-hidden="true" />Email Front Desk</a>
    </div>}
    {showHelp && <Link href="/account/help">Booking & payment help <ChevronRight size={16} aria-hidden="true" /></Link>}
  </aside>;
}
