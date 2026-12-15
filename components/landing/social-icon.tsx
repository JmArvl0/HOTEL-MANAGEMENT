import { Facebook, Instagram, Youtube } from "lucide-react";
import type { SocialPlatform } from "@/lib/website-social";

export function SocialIcon({ platform }: { platform: SocialPlatform }) {
  const props = { size: 21, "aria-hidden": true } as const;
  if (platform === "Facebook") return <Facebook {...props} fill="currentColor" strokeWidth={1} />;
  if (platform === "Instagram") return <Instagram {...props} />;
  if (platform === "YouTube") return <Youtube {...props} />;
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {platform === "TikTok" && <path d="M13 2h3.4c.3 3 2.1 4.9 5.1 5.2v3.5c-2-.1-3.8-.8-5.1-1.8v7.2a6.8 6.8 0 1 1-7.8-6.7V13a3.3 3.3 0 1 0 4.4 3.1Z" />}
    {platform === "Messenger" && <path fillRule="evenodd" d="M12 2C6.1 2 1.7 6.3 1.7 12c0 3 1.2 5.6 3.5 7.4l.2 3.6 3.5-1.9c1 .3 2 .5 3.1.5 5.9 0 10.3-4.2 10.3-9.6S17.9 2 12 2ZM5 15l5.4-6 3.5 2.7L19 9l-5.4 6-3.5-2.7Z" />}
    {platform === "WhatsApp" && <>
      <path d="M3 21.5l1.4-4.9A9.4 9.4 0 1 1 8 20.1Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.3 6.8c.7-.2 1.1 0 1.4.8l.9 2c.3.7-.6 1.2-1 1.8a7.5 7.5 0 0 0 3.7 3.2l1.2-1.4c.3-.3.5-.3 1-.1l2 1c.6.3.5 1.3.1 1.9-1 1.9-3.3 1.7-6.2.1-2.4-1.4-4.6-4.1-4.6-6.5 0-1.3.6-2.4 1.5-2.8Z" />
    </>}
    {platform === "Tripadvisor" && <g stroke="currentColor" strokeWidth="1.7" fill="none">
      <path d="M2 9h4a10 10 0 0 1 12 0h4l-2 2M4 11 2 9m5 0 5 4 5-4m-7 8 2 2 2-2"/>
      {[6.8,17.2].map(cx => <g key={cx}><circle cx={cx} cy="14" r="4.9"/><circle cx={cx} cy="14" r="1.2" fill="currentColor"/></g>)}
    </g>}
  </svg>;
}
