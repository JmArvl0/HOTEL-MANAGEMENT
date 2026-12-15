import { z } from "zod";

export const socialPlatforms = ["Facebook", "Instagram", "TikTok", "YouTube", "Messenger", "WhatsApp", "Tripadvisor"] as const;
export type SocialPlatform = typeof socialPlatforms[number];

const demoHomes = [
  { platform: "Facebook", url: "https://www.facebook.com/" },
  { platform: "Instagram", url: "https://www.instagram.com/" },
  { platform: "TikTok", url: "https://www.tiktok.com/" },
  { platform: "YouTube", url: "https://www.youtube.com/" },
] as const;

export function demoSocialLinks(): SocialLink[] {
  return demoHomes.map(home => ({ ...home, enabled: true }));
}

export function isDemoSocialLink(link: { platform: SocialPlatform; url: string }) {
  return demoHomes.some(home => home.platform === link.platform && home.url === link.url.trim());
}

export const socialExamples: Record<SocialPlatform, string> = {
  Facebook: "https://www.facebook.com/yourhotel",
  Instagram: "https://www.instagram.com/yourhotel",
  TikTok: "https://www.tiktok.com/@yourhotel",
  YouTube: "https://www.youtube.com/@yourhotel",
  Messenger: "https://m.me/yourhotel",
  WhatsApp: "https://wa.me/639171234567",
  Tripadvisor: "https://www.tripadvisor.com/Hotel_Review-…",
};

// Accept direct profile/contact destinations, not arbitrary links or platform redirects.
export function validSocialUrl(platform: SocialPlatform, value: string, isDemo = false) {
  const text = value.trim();
  if (isDemo && isDemoSocialLink({ platform, url: text })) return true;
  if (!/^https:\/\//i.test(text) || /[\s\\]/.test(text) || text.length > 500) return false;
  let url: URL;
  try { url = new URL(text); } catch { return false; }
  if (url.username || url.password || url.port) return false;
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.replace(/\/$/, "");
  const handle = /^\/[a-z0-9_.-]+$/i.test(path);
  switch (platform) {
    case "Facebook":
      return ["facebook.com", "m.facebook.com"].includes(host) &&
        (path === "/profile.php" ? /^\d+$/.test(url.searchParams.get("id") ?? "") :
          handle && !/^\/(?:.*\.php|dialog|share|sharer|login|watch|redirect)$/i.test(path));
    case "Instagram":
      return host === "instagram.com" && /^\/[\w.]+$/.test(path) && !/^\/(?:accounts|explore|p|reel|stories)$/i.test(path);
    case "TikTok":
      return host === "tiktok.com" && /^\/@[\w.]+$/.test(path);
    case "YouTube":
      return ["youtube.com", "m.youtube.com"].includes(host) && /^\/(?:@|channel\/|c\/|user\/)[\w.%-]+$/.test(path);
    case "Messenger":
      return (host === "m.me" && handle) || (host === "messenger.com" && /^\/t\/[\w.-]+$/.test(path));
    case "WhatsApp":
      return (host === "wa.me" && /^\/[1-9]\d{6,14}$/.test(path)) ||
        (host === "api.whatsapp.com" && path === "/send" && /^[1-9]\d{6,14}$/.test(url.searchParams.get("phone") ?? ""));
    case "Tripadvisor":
      return ["tripadvisor.com", "tripadvisor.com.ph"].includes(host) && /^\/Hotel_Review-[^/]+$/i.test(path);
  }
}

export const socialLinksSchema = z.array(z.object({
  platform: z.enum(socialPlatforms),
  url: z.string().trim().max(500),
  enabled: z.boolean(),
}).refine(link => validSocialUrl(link.platform, link.url, true), {
  message: "Use a direct HTTPS profile or contact link for this platform.", path: ["url"],
})).max(socialPlatforms.length).refine(links => new Set(links.map(link => link.platform)).size === links.length,
  "Use one link per social platform.");
export type SocialLink = z.infer<typeof socialLinksSchema>[number];
