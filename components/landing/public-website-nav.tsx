import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import type { WebsiteContent } from "@/lib/website-content";
import { LandingNav } from "./landing-nav";

export async function PublicWebsiteNav({ content: supplied, active, rootLinks = true, bookingHref = "/#book", overHero = false, stayAction }: {
  content?: WebsiteContent;
  active?: string; rootLinks?: boolean; bookingHref?: string; overHero?: boolean;
  stayAction?: "Edit stay" | "Add dates";
}) {
  const content = supplied ?? (await getPublishedWebsiteContent()).content;
  return <LandingNav active={active} rootLinks={rootLinks} bookingHref={bookingHref} stayAction={stayAction} identity={content.identity} contact={{ ...content.contact, isDemo: content.isDemo }} visibleSections={content.pageVisibility} overHero={overHero} />;
}
