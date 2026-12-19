import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { supabase } from "./supabase";
import { getPublishedLocation } from "./location-content-server";
import { getPublishedWebsiteContent } from "./website-content-server";
import { isFeaturedRoomList, type FeaturedRoom } from "./featured-rooms";

export async function readFeaturedRooms(signal: AbortSignal): Promise<{ content: FeaturedRoom[]; unavailable: boolean }> {
  if (!supabase) return { content: [], unavailable: false };
  try {
    const { data, error } = await supabase.from("room_types")
      .select("id,name,description,max_guests,beds,size_sqm,amenities,base_rate,photo_urls")
      .eq("active", true).order("base_rate", { ascending: true }).abortSignal(signal);
    if (!error && isFeaturedRoomList(data)) return { content: data, unavailable: false };
  } catch { /* A transport failure is different from a successful empty catalog. */ }
  return { content: [], unavailable: true };
}

// Revalidate each public section independently. Throw *inside* the data cache so
// Next keeps its last successful value on a failed refresh. A successful empty
// result (unpublished guide or deactivated rooms) must replace the old one.
function homepageSection<T extends { unavailable: boolean }>(name: string, read: (signal: AbortSignal) => Promise<T>) {
  const load = () => read(AbortSignal.timeout(5000));
  const cached = unstable_cache(async () => {
    const result = await load();
    if (result.unavailable) throw new Error(`Could not refresh homepage ${name}`);
    return result;
  }, ["homepage-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "demo", name], { revalidate: 300 });

  return cache(async () => {
    try {
      return await cached();
    } catch {
      // Cold cache or explicit invalidation. Give this section one fresh try
      // without storing an outage as a successful result.
      return load();
    }
  });
}

export const getHomeRooms = homepageSection("rooms", readFeaturedRooms);
export const getHomeLocation = homepageSection("location", getPublishedLocation);
export const getHomeWebsite = homepageSection("website", getPublishedWebsiteContent);
