import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/featured-rooms/route";
import { getHomeLocation, getHomeRooms, getHomeWebsite } from "@/lib/homepage-server";
import { EMPTY_LOCATION } from "@/lib/location-content";
import { testHotel } from "@/tests/fixtures/location-content";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";

const request = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return { supabase: createClient("http://127.0.0.1:54321", "fixture", {
    auth: { persistSession: false }, global: { fetch: request },
  }) };
});
// Exercise cold reads. No Next request cache or previously rendered page in Vitest.
vi.mock("next/cache", () => ({ unstable_cache: <T>(load: T) => load }));

const room = {
  id: "twin", name: "Garden Twin", description: "Garden view", max_guests: 2, beds: "Two beds",
  size_sqm: null, base_rate: "4200.00", amenities: [], photo_urls: [],
};
const outage = () => Response.json({ message: "private upstream failure" }, { status: 500 });
beforeEach(() => request.mockReset());

describe("homepage public reads", () => {
  it("exposes the same active public fields in rate order without a browser cache", async () => {
    request.mockResolvedValueOnce(Response.json([room]));
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ data: [room] });
    const url = new URL(String(request.mock.calls[0][0]));
    expect(url.pathname).toBe("/rest/v1/room_types");
    expect(url.searchParams.get("active")).toBe("eq.true");
    expect(url.searchParams.get("order")).toBe("base_rate.asc");
    expect(url.searchParams.get("select")).toBe("id,name,description,max_guests,beds,size_sqm,amenities,base_rate,photo_urls");
  });

  it("keeps empty publications authoritative, with no retries", async () => {
    request.mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json(EMPTY_LOCATION));
    await expect(getHomeRooms()).resolves.toEqual({ content: [], unavailable: false });
    await expect(getHomeLocation()).resolves.toEqual({ content: EMPTY_LOCATION, unavailable: false });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("recovers each failed read independently on a cold homepage", async () => {
    request.mockResolvedValueOnce(outage()).mockResolvedValueOnce(Response.json([room]))
      .mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ ...EMPTY_LOCATION, hotel: testHotel }))
      .mockResolvedValueOnce(outage()).mockResolvedValueOnce(Response.json({ content: DEFAULT_WEBSITE_CONTENT, images: [], version: 2 }));
    await expect(getHomeRooms()).resolves.toEqual({ content: [room], unavailable: false });
    await expect(getHomeLocation()).resolves.toMatchObject({ content: { hotel: testHotel }, unavailable: false });
    await expect(getHomeWebsite()).resolves.toMatchObject({ version: 2, unavailable: false });
    expect(request).toHaveBeenCalledTimes(6);
  });

  it("does not cache a failure as an empty catalog or leak database errors", async () => {
    request.mockResolvedValueOnce(Response.json([null])).mockResolvedValueOnce(Response.json([{ ...room, base_rate: null }]))
      .mockResolvedValueOnce(outage());
    await expect(getHomeRooms()).resolves.toEqual({ content: [], unavailable: true });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private upstream failure");
  });
});
