import "server-only";
import { cache } from "react";
import { supabase } from "./supabase";
import { DEFAULT_WEBSITE_CONTENT, websiteContentSchema, type WebsiteImage } from "./website-content";

// A failed read does not tell us whether the property is a demo.
const unavailableContent = { ...DEFAULT_WEBSITE_CONTENT, socialLinks: [] };

export const getPublishedWebsiteContent = cache(async () => {
  if (!supabase) return { content: DEFAULT_WEBSITE_CONTENT, images: [] as WebsiteImage[], unavailable: false, version: 0 };
  try {
    const { data, error } = await supabase.rpc("website_landing_public");
    if (error || !data) return { content: unavailableContent, images: [] as WebsiteImage[], unavailable: true, version: 0 };
    const parsed = websiteContentSchema.safeParse(data.content);
    if (parsed.success) parsed.data.socialLinks = parsed.data.socialLinks.filter(link => link.enabled);
    return { content: parsed.success ? parsed.data : unavailableContent, images: (data.images ?? []) as WebsiteImage[], unavailable: !parsed.success, version: Number(data.version ?? 0) };
  } catch { return { content: unavailableContent, images: [] as WebsiteImage[], unavailable: true, version: 0 }; }
});
