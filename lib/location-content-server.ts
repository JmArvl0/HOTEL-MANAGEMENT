// Server-only data boundary. Import the pure location-content module from clients.
import { supabase } from "@/lib/supabase";
import { cache } from "react";
import { EMPTY_LOCATION, isLocationResponse, type LocationContent } from "@/lib/location-content";

export const getPublishedLocation = cache(async (signal?: AbortSignal): Promise<{ content: LocationContent; unavailable: boolean }> => {
  if (!supabase) return { content: EMPTY_LOCATION, unavailable: false };
  try {
    const query = supabase.rpc("website_location_public");
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error || !isLocationResponse(data)) return { content: EMPTY_LOCATION, unavailable: true };
    return { content: data, unavailable: false };
  } catch { return { content: EMPTY_LOCATION, unavailable: true }; }
});
